from django.contrib.auth.models import User
from django.db import models

from tasks.models import Subject


class Note(models.Model):
    COLOR_CHOICES = [(c, c) for c in ('violet', 'blue', 'green', 'yellow', 'pink', 'gray')]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='notes')
    subject = models.ForeignKey(Subject, on_delete=models.SET_NULL, null=True, blank=True,
                                related_name='notes')
    title = models.CharField(max_length=200)
    content = models.TextField(blank=True)
    color = models.CharField(max_length=10, choices=COLOR_CHOICES, default='violet')
    pinned = models.BooleanField(default=False)
    link = models.URLField(blank=True, help_text='Optional lecture / resource link')
    created = models.DateTimeField(auto_now_add=True)
    updated = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-pinned', '-updated']

    def __str__(self):
        return self.title
