from django.contrib.auth.models import User
from django.db import models
from django.db.models.signals import post_save
from django.dispatch import receiver


class UserProfile(models.Model):
    """Extra per-user settings: theme, background and daily focus goal."""

    THEME_CHOICES = [('dark', 'Dark'), ('light', 'Light')]

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')
    display_name = models.CharField(max_length=80, blank=True)
    theme = models.CharField(max_length=10, choices=THEME_CHOICES, default='dark')
    background = models.CharField(max_length=40, default='aurora')
    palette = models.CharField(max_length=20, default='mocha')
    daily_goal_minutes = models.PositiveIntegerField(default=120)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'Profile of {self.user.username}'


@receiver(post_save, sender=User)
def create_profile(sender, instance, created, **kwargs):
    if created:
        UserProfile.objects.get_or_create(user=instance)
