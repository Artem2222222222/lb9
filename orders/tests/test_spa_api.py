"""Тесты API, добавленного для React-клиента (лабораторная работа №9).

Проверяется именно то, чего витрине не хватало: регистрация и «кто я», перенос
гостевой корзины, подсказки интерфейсу (allowed_transitions, can_cancel) и ошибка
500 при оформлении без способа получения, которую нашёл новый клиент.

Отдельный класс SchemaContractTests — контрактный: если кто-то добавит адрес без
сериализатора или SerializerMethodField без типа, тест упадёт и неточная схема
не доедет до фронтенда.
"""

import io
import tempfile
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.management import call_command
from django.test import SimpleTestCase
from rest_framework.test import APITestCase

from catalog.models import Category, Product
from orders.models import Order
from orders.services import mark_paid

User = get_user_model()

MANAGER_GROUP = "Менеджеры магазина"

# Оформление без delivery_method: способ получения у модели имеет default,
# и раньше такой запрос падал в place_order с TypeError (500).
CHECKOUT_WITHOUT_DELIVERY = {
    "full_name": "Анна",
    "phone": "+7 913 000-00-00",
    "email": "a@example.com",
}


class SpaApiTests(APITestCase):
    """API, которое добавлено для React-фронтенда в лабораторной №9."""

    @classmethod
    def setUpTestData(cls):
        category = Category.objects.create(name="Книги", slug="books")
        cls.book = Product.objects.create(
            category=category,
            name="Канбан",
            slug="kanban",
            sku="BK-1",
            price=Decimal("990"),
            stock=3,
        )
        cls.hidden = Product.objects.create(
            category=category,
            name="Снят",
            slug="old",
            sku="BK-2",
            price=Decimal("1"),
            stock=5,
            is_active=False,
        )
        cls.buyer = User.objects.create_user("buyer", password="pass12345")
        cls.manager = User.objects.create_user("manager", password="pass12345", is_staff=True)
        call_command("setup_groups", stdout=io.StringIO())
        cls.manager.groups.add(Group.objects.get(name=MANAGER_GROUP))

    def buy(self, user=None, **overrides):
        """Корзина плюс оформление заказа: возвращает данные ответа API."""
        self.client.force_authenticate(user or self.buyer)
        self.client.post("/api/cart/items/", {"product": self.book.pk, "quantity": 1})
        data = {**CHECKOUT_WITHOUT_DELIVERY, "delivery_method": "pickup", **overrides}
        response = self.client.post("/api/orders/", data, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        return response.data

    def test_register_validates_password_and_logs_in_with_token(self):
        weak = self.client.post(
            "/api/auth/register/",
            {"username": "ivan", "email": "i@example.com", "password": "123"},
        )
        self.assertEqual(weak.status_code, 400)
        self.assertIn("password", weak.data)

        ok = self.client.post(
            "/api/auth/register/",
            {"username": "ivan", "email": "i@example.com", "password": "Reactdjango2026"},
        )
        self.assertEqual(ok.status_code, 201, ok.data)
        self.assertNotIn("password", ok.data)

        token = self.client.post(
            "/api/auth/token/", {"username": "ivan", "password": "Reactdjango2026"}
        )
        self.assertEqual(token.status_code, 200, token.data)
        self.assertIn("refresh", token.data)

    def test_register_requires_unique_username_and_email(self):
        self.client.post(
            "/api/auth/register/",
            {"username": "ivan", "email": "i@example.com", "password": "Reactdjango2026"},
        )
        again = self.client.post(
            "/api/auth/register/",
            {"username": "ivan", "email": "other@example.com", "password": "Reactdjango2026"},
        )
        self.assertEqual(again.status_code, 400)
        self.assertIn("username", again.data)

    def test_me_is_closed_for_guests_and_shows_role(self):
        anonymous = self.client.get("/api/auth/me/")
        self.assertEqual(anonymous.status_code, 401)

        self.client.force_authenticate(self.buyer)
        self.assertFalse(self.client.get("/api/auth/me/").data["is_manager"])

        self.client.force_authenticate(self.manager)
        self.assertTrue(self.client.get("/api/auth/me/").data["is_manager"])

    def test_merge_adds_guest_items_skips_hidden_and_respects_stock(self):
        self.client.force_authenticate(self.buyer)
        self.client.post("/api/cart/items/", {"product": self.book.pk, "quantity": 2})
        response = self.client.post(
            "/api/cart/merge/",
            {
                "items": [
                    {"product": self.book.pk, "quantity": 2},
                    {"product": self.hidden.pk, "quantity": 1},
                ]
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(len(response.data["items"]), 1)
        item = response.data["items"][0]
        self.assertEqual(item["quantity"], 3)  # 2 + 2, но на складе только 3
        self.assertEqual(item["slug"], "kanban")
        self.assertEqual(item["stock"], 3)

    def test_merge_is_closed_for_guests(self):
        response = self.client.post("/api/cart/merge/", {"items": []}, format="json")
        self.assertEqual(response.status_code, 401)

    def test_cart_item_has_slug_image_and_stock(self):
        self.client.force_authenticate(self.buyer)
        response = self.client.post("/api/cart/items/", {"product": self.book.pk, "quantity": 1})
        item = response.data["items"][0]
        self.assertEqual(item["slug"], "kanban")
        self.assertIn("image", item)
        self.assertEqual(item["stock"], 3)

    def test_checkout_without_delivery_method_is_400_not_500(self):
        self.client.force_authenticate(self.buyer)
        self.client.post("/api/cart/items/", {"product": self.book.pk})
        response = self.client.post("/api/orders/", CHECKOUT_WITHOUT_DELIVERY, format="json")
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn("delivery_method", response.data)

    def test_allowed_transitions_and_can_cancel(self):
        order = self.buy()

        # Покупатель видит свой новый заказ и может его отменить,
        # но переходов по автомату ему не показывают.
        detail = self.client.get(f"/api/orders/{order['id']}/").data
        self.assertEqual(detail["allowed_transitions"], [])
        self.assertTrue(detail["can_cancel"])

        # Менеджеру доступны переходы из текущего статуса, кроме «Оплачен»:
        # этот статус ставит только платёжный шлюз.
        self.client.force_authenticate(self.manager)
        detail = self.client.get(f"/api/orders/{order['id']}/").data
        self.assertEqual(detail["allowed_transitions"], ["cancelled"])
        self.assertFalse(detail["can_cancel"])

        # После оплаты появляется и подтверждение — ровно то, что нарисует интерфейс.
        mark_paid(Order.objects.get(pk=order["id"]))
        detail = self.client.get(f"/api/orders/{order['id']}/").data
        self.assertEqual(detail["allowed_transitions"], ["cancelled", "confirmed"])

    def test_cancelling_by_manager_requires_a_reason(self):
        order = self.buy()
        self.client.force_authenticate(self.manager)
        url = f"/api/orders/{order['id']}/status/"

        without_comment = self.client.post(url, {"status": "cancelled"}, format="json")
        self.assertEqual(without_comment.status_code, 400, without_comment.data)
        self.assertIn("comment", without_comment.data)

        with_comment = self.client.post(
            url, {"status": "cancelled", "comment": "Клиент передумал"}, format="json"
        )
        self.assertEqual(with_comment.status_code, 200, with_comment.data)
        self.assertEqual(with_comment.data["status"], "cancelled")
        self.assertEqual(Order.objects.get(pk=order["id"]).status, "cancelled")

    def test_second_review_for_the_same_product_is_400(self):
        """Ответ — список, а не объект: SPA показывает его над формой отзыва."""
        url = f"/api/catalog/products/{self.book.slug}/reviews/"
        self.client.force_authenticate(self.buyer)
        first = self.client.post(url, {"rating": 5, "text": "Отличная книга"}, format="json")
        self.assertEqual(first.status_code, 201, first.data)

        second = self.client.post(url, {"rating": 4, "text": "Ещё раз"}, format="json")
        self.assertEqual(second.status_code, 400, second.data)
        self.assertIsInstance(second.data, list)
        self.assertIn("уже оставили отзыв", second.data[0])


class SchemaContractTests(SimpleTestCase):
    """Схема OpenAPI обязана собираться без единого предупреждения."""

    def test_openapi_schema_has_no_errors_or_warnings(self):
        with tempfile.NamedTemporaryFile(suffix=".yml") as schema:
            call_command(
                "spectacular",
                "--validate",
                "--fail-on-warn",
                "--file",
                schema.name,
                stdout=io.StringIO(),
            )
