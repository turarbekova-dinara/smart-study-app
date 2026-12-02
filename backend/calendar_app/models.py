from django.contrib.auth.models import User
from django.db import models


class Event(models.Model):
    KIND_CHOICES = [('class', 'Class'), ('exam', 'Exam'), ('deadline', 'Deadline'),
                    ('study', 'Study'), ('personal', 'Personal')]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='events')
    title = models.CharField(max_length=200)
    date = models.DateField()
    start_time = models.TimeField(null=True, blank=True)
    end_time = models.TimeField(null=True, blank=True)
    kind = models.CharField(max_length=10, choices=KIND_CHOICES, default='study')
    description = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['date', 'start_time']

    def __str__(self):
        return f'{self.title} ({self.date})'
