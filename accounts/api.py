"""API учётных записей для SPA: регистрация и «кто я».

HTML-витрина пользуется страницами Django (accounts/views.py), а React-клиент
работает по JWT и ему нужны два адреса, которых у витрины не было:

* ``POST /api/auth/register/`` — создать покупателя. Токены регистрация не
  выдаёт: клиент входит тем же адресом, что и всегда (``/api/auth/token/``),
  чтобы правило «вход — это один путь» осталось в одном месте;
* ``GET /api/auth/me/`` — кто вошёл. Вместо имени группы отдаём флаг
  ``is_manager``, посчитанный по праву ``orders.change_order``: переименуют
  группу или выдадут права иначе — интерфейс останется верным.

Модуль подключается в config/urls.py до cart.api и orders.api: адреса
начинаются с ``auth/`` и с роутерами других приложений не пересекаются.
"""

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.urls import path
from rest_framework import generics, permissions, serializers

User = get_user_model()


class RegisterSerializer(serializers.ModelSerializer):
    """Регистрация покупателя: пароль пишется, но никогда не читается."""

    password = serializers.CharField(write_only=True, style={"input_type": "password"})

    class Meta:
        model = User
        fields = ["id", "username", "email", "password"]
        # Модель пользователя пускает пустой email, а SPA без него не сможет
        # ни ответить покупателю, ни восстановить пароль, — поэтому он обязателен.
        extra_kwargs = {"email": {"required": True}}

    def validate_password(self, value):
        """Проверка пароля теми же валидаторами, что у страницы регистрации Django."""
        try:
            validate_password(value)
        except ValidationError as error:
            raise serializers.ValidationError(error.messages) from error
        return value

    def create(self, validated_data):
        return User.objects.create_user(**validated_data)


class MeSerializer(serializers.ModelSerializer):
    """Текущий пользователь: клиенту нужны имя, почта, имя-фамилия и роль."""

    is_manager = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "username", "email", "first_name", "last_name", "is_manager"]
        read_only_fields = fields

    def get_is_manager(self, user) -> bool:
        return user.has_perm("orders.change_order")


class RegisterView(generics.CreateAPIView):
    """Открытый адрес: регистрация доступна гостю."""

    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]


class MeView(generics.RetrieveAPIView):
    """«Кто я»: объект — сам пользователь, взять его больше неоткуда."""

    serializer_class = MeSerializer

    def get_object(self):
        return self.request.user


urlpatterns = [
    path("auth/register/", RegisterView.as_view(), name="api-register"),
    path("auth/me/", MeView.as_view(), name="api-me"),
]
