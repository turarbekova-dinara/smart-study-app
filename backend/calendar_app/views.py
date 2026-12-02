from rest_framework import generics

from .models import Event
from .serializers import EventSerializer


class EventList(generics.ListCreateAPIView):
    """GET /api/events/?start=YYYY-MM-DD&end=YYYY-MM-DD  ·  POST /api/events/"""
    serializer_class = EventSerializer

    def get_queryset(self):
        qs = Event.objects.filter(user=self.request.user)
        start = self.request.query_params.get('start')
        end = self.request.query_params.get('end')
        if start:
            qs = qs.filter(date__gte=start[:10])
        if end:
            qs = qs.filter(date__lte=end[:10])
        return qs

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class EventDetail(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = EventSerializer

    def get_queryset(self):
        return Event.objects.filter(user=self.request.user)
