from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path


def health(request):
    return JsonResponse({'status': 'ok', 'app': 'Smart Study API'})


urlpatterns = [
    path('', health),
    path('admin/', admin.site.urls),
    path('api/auth/', include('users.urls')),
    path('api/', include('tasks.urls')),
    path('api/notes/', include('notes.urls')),
    path('api/events/', include('calendar_app.urls')),
    path('api/', include('focus.urls')),
]
