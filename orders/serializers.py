"""Сериализаторы заказов: для чтения и для записи — разные.

OrderSerializer целиком только для чтения: суммы, статус и историю считает сервер,
и клиент не должен иметь возможности их прислать. CheckoutSerializer принимает ровно
то, что вводит покупатель, — те же поля, что у CheckoutForm.
"""

from django.core.exceptions import ValidationError
from django.urls import reverse
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from payments.models import Payment
from payments.serializers import PaymentSerializer

from .models import Order, OrderItem, OrderStatusLog
from .validators import normalize_phone


class OrderItemSerializer(serializers.ModelSerializer):
    """Позиция заказа: имя, название варианта и цена — снимок на момент оформления."""

    total = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = OrderItem
        fields = [
            "product",
            "product_name",
            "variant",
            "variant_name",
            "price",
            "quantity",
            "total",
        ]


class OrderStatusLogSerializer(serializers.ModelSerializer):
    """Запись журнала: кто сменил статус, когда и почему."""

    changed_by = serializers.StringRelatedField()

    class Meta:
        model = OrderStatusLog
        fields = ["from_status", "to_status", "changed_by", "comment", "created_at"]


class OrderSerializer(serializers.ModelSerializer):
    """Заказ целиком, только на чтение.

    Лаба №9 добавила два поля-подсказки для SPA, чтобы интерфейс не дублировал
    автомат статусов из модели:

    * ``allowed_transitions`` — какие переходы доступны менеджеру прямо сейчас
      (пусто у покупателя и у заказа в конечном статусе);
    * ``can_cancel`` — можно ли покупателю отменить этот заказ (правило
      «только свой и только новый» живёт в модели).
    """

    items = OrderItemSerializer(many=True, read_only=True)
    history = OrderStatusLogSerializer(many=True, read_only=True)
    # Платежи (доработка №8): клиент видит попытки оплаты, но присылать их не может.
    payments = PaymentSerializer(many=True, read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    payment_status = serializers.SerializerMethodField()
    payment_url = serializers.SerializerMethodField()
    # allow_null: у заказа без промокода поле пустое, и в схеме это должно быть видно.
    promo_code = serializers.StringRelatedField(allow_null=True)
    allowed_transitions = serializers.SerializerMethodField()
    can_cancel = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            "id",
            "status",
            "status_display",
            "payment_status",
            "payment_url",
            "payments",
            "full_name",
            "phone",
            "email",
            "delivery_method",
            "address",
            "comment",
            "promo_code",
            "subtotal",
            "discount",
            "delivery_cost",
            "total",
            "items",
            "history",
            "created_at",
            "allowed_transitions",
            "can_cancel",
        ]
        read_only_fields = fields

    def _user(self):
        """Пользователь из контекста. Без request (например, в shell) его нет."""
        request = self.context.get("request")
        return request.user if request else None

    @extend_schema_field(serializers.ChoiceField(choices=Payment.Status.choices, allow_null=True))
    def get_payment_status(self, obj):
        """Статус последней попытки оплаты. None — оплату ещё не начинали."""
        payment = obj.payments.first()
        return payment.status if payment else None

    @extend_schema_field(serializers.URLField(allow_null=True))
    def get_payment_url(self, obj):
        """Ссылка на страницу-заглушку шлюза для покупателя заказа."""
        request = self.context.get("request")
        if request is not None and obj.user_id != request.user.pk:
            # Менеджеру ссылка не нужна: страница оплаты открывается только владельцу.
            return None
        if not obj.can_be_paid_by_customer:
            return None
        url = reverse("payments:gateway", args=[obj.pk])
        # Абсолютный адрес удобнее мобильному клиенту; без запроса отдаём относительный.
        return request.build_absolute_uri(url) if request is not None else url

    @extend_schema_field(serializers.ListField(child=serializers.ChoiceField(Order.Status.choices)))
    def get_allowed_transitions(self, order):
        """Переходы, доступные менеджеру: подсказка для кнопок в интерфейсе.

        «Оплачен» из списка исключён: этот статус ставит только платёжный шлюз,
        и кнопка, которая гарантированно вернёт 400, интерфейсу не нужна.
        """
        user = self._user()
        if user is None or not user.has_perm("orders.change_order"):
            return []
        allowed = set(Order.TRANSITIONS[order.status]) - {Order.Status.PAID}
        return sorted(allowed)

    @extend_schema_field(serializers.BooleanField())
    def get_can_cancel(self, order) -> bool:
        user = self._user()
        return user is not None and order.user_id == user.pk and order.can_be_cancelled_by_customer


class CheckoutSerializer(serializers.ModelSerializer):
    """Данные покупателя при оформлении заказа.

    Ключи validated_data совпадают с параметрами place_order. Правила вроде
    «курьеру нужен адрес» проверяет не сериализатор, а сервис: он общий для
    страницы, API и любого будущего входа.
    """

    promo_code = serializers.CharField(max_length=30, required=False, allow_blank=True)

    class Meta:
        model = Order
        fields = [
            "full_name",
            "phone",
            "email",
            "delivery_method",
            "address",
            "comment",
            "promo_code",
        ]
        # У поля есть default в модели, поэтому ModelSerializer сделал его необязательным.
        # Но default не попадает в validated_data, и place_order падал с TypeError
        # (ошибка 500 вместо понятного 400) на запросе без delivery_method.
        # HTML-форма всегда присылала это поле, поэтому раньше ошибка не проявлялась.
        extra_kwargs = {"delivery_method": {"required": True}}

    def validate_phone(self, value):
        # DRF не понимает ValidationError из Django и вернул бы 500,
        # поэтому переводим её в serializers.ValidationError — ответ 400 у поля phone.
        try:
            return normalize_phone(value)
        except ValidationError as error:
            raise serializers.ValidationError(error.messages) from error


class StatusChangeSerializer(serializers.Serializer):
    """Смена статуса менеджером: новый статус и комментарий.

    Отмена — единственный переход, который менеджер обязан объяснить
    (самостоятельное задание №3): без причины отмены заказ не отменяется,
    и проверка живёт здесь, на сервере, а не только в модальном окне интерфейса.
    """

    status = serializers.ChoiceField(choices=Order.Status.choices)
    comment = serializers.CharField(max_length=300, required=False, allow_blank=True)

    def validate(self, attrs):
        if attrs["status"] == Order.Status.CANCELLED and not attrs.get("comment", "").strip():
            raise serializers.ValidationError({"comment": "Укажите причину отмены заказа."})
        return attrs
