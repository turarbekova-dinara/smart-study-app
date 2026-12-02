from django.urls import path

from .views import SessionListCreate, analytics, stats

urlpatterns = [
    path('sessions/', SessionListCreate.as_view()),
    path('stats/', stats),
    path('analytics/', analytics),
]
