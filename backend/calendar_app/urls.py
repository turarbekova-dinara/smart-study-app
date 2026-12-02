from django.urls import path

from .views import EventDetail, EventList

urlpatterns = [
    path('', EventList.as_view()),
    path('<int:pk>/', EventDetail.as_view()),
]
