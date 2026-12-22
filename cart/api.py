"""API корзины: маршруты и представления в одном файле, как в catalog/api.py.

API — ещё один вход в тот же сервисный слой, что и HTML-страницы: правила
(не больше остатка варианта, снятый с продажи товар или вариант) живут
в cart.services, а не здесь.
Своих permission_classes у представлений нет: действует IsAuthenticated по умолчанию,
то есть корзина в API доступна только вошедшим.

Вариант (доработка №3) передаётся необязательным полем variant в теле запроса
или параметром ?variant= — так старые клиенты и адреса /api/cart/items/<product_id>/
продолжают работать без изменений.

Лаба №9:
* представления стали GenericAPIView с serializer_class — drf-spectacular знает,
  что принимает и что отдаёт каждый адрес (было «unable to guess serializer»);
* @extend_schema(responses=CartSerializer) там, где запрос и ответ разные;
* параметр пути product_id размечен как int — в схеме это целое число, а не строка;
* появился POST /api/cart/merge/ — перенос корзины гостя из браузера в базу.
"""

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Prefetch
from django.shortcuts import get_object_or_404
from django.urls import path
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.generics import GenericAPIView
from rest_framework.response import Response

from catalog.models import Product, ProductVariant

from .models import CartItem
from .serializers import (
    AddItemSerializer,
    CartSerializer,
    MergeSerializer,
    QuantitySerializer,
)
from .services import add_to_cart, get_cart, set_quantity


def variant_from_request(request, product):
    """Вариант из запроса: поле variant в теле либо параметр ?variant=.

    Пустое значение означает товар без вариантов — поведение лабы №6.
    """
    raw = request.query_params.get("variant") or request.data.get("variant")
    return variant_by_id(raw, product)


def variant_by_id(raw, product):
    """Вариант по id: пусто — None, чужой или несуществующий — ошибка 400."""
    if raw in (None, ""):
        return None
    variant = (
        ProductVariant.objects.filter(pk=raw, product=product).first()
        if str(raw).isdigit()
        else None
    )
    if variant is None:
        raise serializers.ValidationError({"variant": "У этого товара нет такого варианта."})
    return variant


def cart_response(request, cart):
    """Готовит ответ «корзина целиком».

    prefetch_related убирает N+1: свойства Cart.total и Cart.count перебирают
    items.all(), и с prefetch вся корзина собирается за два запроса. Вместе
    с позицией подгружаются товар и вариант: цена и остаток берутся из варианта.
    context с запросом нужен ImageField: только по нему строится полный адрес картинки.
    """
    items = CartItem.objects.select_related("product", "variant")
    cart = type(cart).objects.prefetch_related(Prefetch("items", queryset=items)).get(pk=cart.pk)
    return Response(CartSerializer(cart, context={"request": request}).data)


class CartView(GenericAPIView):
    """Текущая корзина покупателя; при первом обращении она создаётся."""

    serializer_class = CartSerializer

    def get(self, request):
        return cart_response(request, get_cart(request, create=True))


class CartItemsView(GenericAPIView):
    """Добавление товара (или варианта товара) в корзину."""

    serializer_class = AddItemSerializer

    @extend_schema(responses=CartSerializer)
    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        product = serializer.validated_data["product"]
        variant = variant_from_request(request, product)
        cart = get_cart(request, create=True)
        try:
            add_to_cart(cart, product, serializer.validated_data["quantity"], variant)
        except DjangoValidationError as error:
            # Ошибка бизнес-правила сервиса превращается в понятный ответ 400.
            raise serializers.ValidationError(error.messages) from error
        return cart_response(request, cart)


class CartItemDetailView(GenericAPIView):
    """Изменение количества и удаление позиции; variant различает строки товара."""

    serializer_class = QuantitySerializer

    @extend_schema(responses=CartSerializer)
    def patch(self, request, product_id: int):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        cart = get_cart(request, create=True)
        product = get_object_or_404(Product, pk=product_id)
        variant = variant_from_request(request, product)
        try:
            set_quantity(cart, product, serializer.validated_data["quantity"], variant)
        except DjangoValidationError as error:
            # Ошибка бизнес-правила сервиса превращается в понятный ответ 400.
            raise serializers.ValidationError(error.messages) from error
        return cart_response(request, cart)

    @extend_schema(request=None, responses=CartSerializer)
    def delete(self, request, product_id: int):
        cart = get_cart(request, create=True)
        product = get_object_or_404(Product, pk=product_id)
        variant = variant_from_request(request, product)
        cart.items.filter(product=product, variant=variant).delete()
        return cart_response(request, cart)


class CartMergeView(GenericAPIView):
    """Переносит в корзину пользователя товары гостевой корзины из браузера.

    Гость держит корзину в localStorage, и при входе по JWT сигнал user_logged_in
    (на нём держится слияние корзин в HTML-части) не срабатывает. Поэтому клиент
    сам присылает содержимое своей корзины, а сервер переносит его одной транзакцией:
    количество ограничивает add_to_cart по остатку, снятые с продажи товары
    и позиции без обязательного варианта просто пропускаются.
    """

    serializer_class = MergeSerializer

    @extend_schema(responses=CartSerializer)
    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        lines = serializer.validated_data["items"]
        products = Product.objects.active().in_bulk([line["product"] for line in lines])
        cart = get_cart(request, create=True)
        with transaction.atomic():
            for line in lines:
                product = products.get(line["product"])
                if product is None:
                    # Снятый с продажи или исчезнувший товар — не повод ронять перенос.
                    continue
                # Вариант ищем так же молча: чужая или исчезнувшая строка не должна
                # отклонять весь перенос — остальные позиции покупателю нужны.
                variant = (
                    ProductVariant.objects.filter(pk=line["variant"], product=product).first()
                    if line.get("variant")
                    else None
                )
                try:
                    add_to_cart(cart, product, line["quantity"], variant)
                except DjangoValidationError:
                    # Товар с вариантами без выбранного варианта: строку пропускаем.
                    continue
        return cart_response(request, cart)


urlpatterns = [
    path("cart/", CartView.as_view(), name="api-cart"),
    path("cart/items/", CartItemsView.as_view(), name="api-cart-items"),
    path("cart/items/<int:product_id>/", CartItemDetailView.as_view(), name="api-cart-item"),
    path("cart/merge/", CartMergeView.as_view(), name="api-cart-merge"),
]
