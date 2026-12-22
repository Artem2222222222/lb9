"""API заказов: список, создание, отмена покупателем и смена статуса менеджером.

Набор миксинов вместо ModelViewSet: у заказа есть только список, просмотр и создание.
Методов PUT, PATCH и DELETE нет вообще — нет и риска их неправильно защитить.

Лаба №9 добавила три вещи, без которых SPA не мог обойтись:

* защиту от генерации схемы без пользователя (``swagger_fake_view``): при сборке
  OpenAPI drf-spectacular вызывает get_queryset от AnonymousUser, и фильтр
  ``user=request.user`` падал;
* ``@extend_schema`` для действий: запрос и ответ у создания, отмены и смены
  статуса описаны явно, поэтому у адресов есть типы;
* ``self.get_serializer(order)`` вместо ``OrderSerializer(order)``: сериализатор
  получает request в контексте, а без него allowed_transitions, can_cancel
  и payment_url не знают пользователя.
"""

from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, permissions, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.routers import SimpleRouter

from cart.services import get_cart

from .models import Order
from .serializers import CheckoutSerializer, OrderSerializer, StatusChangeSerializer
from .services import OrderError, cancel_by_customer, change_status, place_order


class IsOrderManager(permissions.BasePermission):
    """Своё правило авторизации: статус меняет только группа «Менеджеры магазина»."""

    message = "Менять статус заказов могут только менеджеры магазина."

    def has_permission(self, request, view):
        return request.user.has_perm("orders.change_order")


class OrderViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    """Заказы: покупатель видит только свои, менеджер — все."""

    serializer_class = OrderSerializer
    filter_backends = [DjangoFilterBackend]
    # Менеджер получает очередь новых заказов: /api/orders/?status=new
    filterset_fields = ["status"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            # Генерация схемы: у запроса нет пользователя, и фильтр по user упал бы.
            return Order.objects.none()
        queryset = Order.objects.prefetch_related(
            "items", "history__changed_by", "payments"
        ).select_related("promo_code")
        if self.request.user.has_perm("orders.view_order"):
            return queryset  # менеджер видит все заказы
        # Чужой заказ отдаёт 404, как и в HTML-части: чужого заказа для покупателя не существует.
        return queryset.filter(user=self.request.user)

    @extend_schema(request=CheckoutSerializer, responses={201: OrderSerializer})
    def create(self, request, *args, **kwargs):
        checkout = CheckoutSerializer(data=request.data)
        checkout.is_valid(raise_exception=True)
        cart = get_cart(request)
        if cart is None:
            raise serializers.ValidationError({"detail": "Корзина пуста."})
        try:
            order = place_order(user=request.user, cart=cart, **checkout.validated_data)
        except OrderError as error:
            # Ошибка бизнес-правила — это 400 с текстом, а не 500.
            raise serializers.ValidationError({"detail": str(error)}) from error
        return Response(self.get_serializer(order).data, status=status.HTTP_201_CREATED)

    @extend_schema(request=None, responses=OrderSerializer)
    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        try:
            order = cancel_by_customer(self.get_object(), request.user)
        except OrderError as error:
            raise serializers.ValidationError({"detail": str(error)}) from error
        return Response(self.get_serializer(order).data)

    @extend_schema(request=StatusChangeSerializer, responses=OrderSerializer)
    @action(
        detail=True,
        methods=["post"],
        url_path="status",
        permission_classes=[permissions.IsAuthenticated, IsOrderManager],
    )
    def set_status(self, request, pk=None):
        data = StatusChangeSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            order = change_status(
                self.get_object(),
                data.validated_data["status"],
                by=request.user,
                comment=data.validated_data.get("comment", ""),
            )
        except OrderError as error:
            raise serializers.ValidationError({"detail": str(error)}) from error
        return Response(self.get_serializer(order).data)


# SimpleRouter, а не DefaultRouter: под префиксом api/ уже есть корневой
# эндпоинт роутера сотрудников, второй /api/ не нужен.
router = SimpleRouter()
router.register("orders", OrderViewSet, basename="order")

urlpatterns = router.urls
