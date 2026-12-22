"""Сериализаторы корзины для API.

Обычные Serializer, а не ModelSerializer: ответ — не одна модель, а корзина целиком
с итогами по строкам, которые считает сервисный слой.

Поля variant_id и variant_name добавлены доработкой №3. Старые ключи (product_id, name,
price, quantity, total) не изменились: у товара без вариантов вариант равен null,
а name и price по-прежнему описывают товар.

Лаба №9 добавила в позицию slug, image и stock: SPA строит ссылку на товар,
показывает картинку и ограничивает кнопку «+» остатком. Остаток берётся у варианта,
если позиция привязана к варианту, — иначе у товара (свойство CartItem.available_stock).
"""

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from catalog.models import Product


class CartItemSerializer(serializers.Serializer):
    """Позиция корзины: id, название, адрес и остаток товара берём из связанных объектов."""

    product_id = serializers.IntegerField(source="product.pk")
    name = serializers.CharField(source="product.name")
    slug = serializers.CharField(source="product.slug")
    # ImageField строит полный адрес картинки по запросу, поэтому ответ корзины
    # собирается с context={"request": request}.
    image = serializers.ImageField(source="product.image", allow_null=True)
    stock = serializers.IntegerField(source="available_stock")
    price = serializers.DecimalField(source="unit_price", max_digits=10, decimal_places=2)
    quantity = serializers.IntegerField()
    total = serializers.DecimalField(max_digits=12, decimal_places=2)
    variant_id = serializers.SerializerMethodField()
    variant_name = serializers.SerializerMethodField()

    @extend_schema_field(serializers.IntegerField(allow_null=True))
    def get_variant_id(self, item):
        return item.variant_id

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_variant_name(self, item):
        return item.variant.name if item.variant_id else None


class CartSerializer(serializers.Serializer):
    """Корзина целиком: позиции, количество штук и сумма."""

    items = CartItemSerializer(many=True)
    count = serializers.IntegerField()
    total = serializers.DecimalField(max_digits=12, decimal_places=2)


class AddItemSerializer(serializers.Serializer):
    """Добавление товара: DRF сам проверит, что товар существует и активен.

    variant необязателен: товар без вариантов кладётся в корзину как раньше,
    товар с вариантами без variant отклоняется сервисом с понятным текстом.
    Поле объявлено ради схемы OpenAPI: клиент может передать вариант и телом,
    и параметром ?variant= (так делают старые клиенты), поэтому существование
    и принадлежность варианта проверяет variant_by_id в api.py.
    """

    product = serializers.PrimaryKeyRelatedField(queryset=Product.objects.active())
    quantity = serializers.IntegerField(min_value=1, default=1)
    variant = serializers.IntegerField(required=False, allow_null=True, default=None)


class QuantitySerializer(serializers.Serializer):
    """Новое количество товара в корзине; 0 удаляет позицию.

    variant различает строки товара с вариантами — по той же причине,
    что и в AddItemSerializer, поле объявлено здесь, а проверяется в api.py.
    """

    quantity = serializers.IntegerField(min_value=0)
    variant = serializers.IntegerField(required=False, allow_null=True, default=None)


class MergeLineSerializer(serializers.Serializer):
    """Строка гостевой корзины из localStorage браузера.

    product и variant — простые числа, а не PrimaryKeyRelatedField: строку снятого
    с продажи товара нельзя отклонять ошибкой всего запроса, её нужно пропустить,
    поэтому существование проверяет представление, а не DRF.
    """

    product = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=1, max_value=99)
    variant = serializers.IntegerField(required=False, allow_null=True, default=None)


class MergeSerializer(serializers.Serializer):
    """Гостевая корзина целиком: при входе переносится на сервер одним запросом."""

    items = MergeLineSerializer(many=True)
