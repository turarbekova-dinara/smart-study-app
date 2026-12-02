from datetime import timedelta

from django.db.models import Sum
from django.utils import timezone
from rest_framework import generics
from rest_framework.decorators import api_view
from rest_framework.response import Response

from calendar_app.models import Event
from calendar_app.serializers import EventSerializer
from tasks.models import Task
from users.models import UserProfile

from .models import StudySession
from .serializers import StudySessionSerializer


class SessionListCreate(generics.ListCreateAPIView):
    """GET /api/sessions/?days=7  ·  POST /api/sessions/ {minutes, subject?, task?}"""
    serializer_class = StudySessionSerializer

    def get_queryset(self):
        qs = StudySession.objects.filter(user=self.request.user).select_related('subject', 'task')
        days = self.request.query_params.get('days')
        if days and days.isdigit():
            since = timezone.localdate() - timedelta(days=int(days) - 1)
            qs = qs.filter(created_at__date__gte=since)
        return qs

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


@api_view(['GET'])
def stats(request):
    """Everything the dashboard needs in one request."""
    user = request.user
    today = timezone.localdate()
    profile, _ = UserProfile.objects.get_or_create(user=user)
    sessions = StudySession.objects.filter(user=user)

    # Focus minutes for the last 7 days (oldest first)
    week = []
    for offset in range(6, -1, -1):
        day = today - timedelta(days=offset)
        minutes = sessions.filter(created_at__date=day).aggregate(s=Sum('minutes'))['s'] or 0
        week.append({'date': day.isoformat(), 'minutes': minutes})

    # Streak: consecutive days (ending today or yesterday) with at least one session
    study_days = set(sessions.dates('created_at', 'day'))
    streak = 0
    cursor = today if today in study_days else today - timedelta(days=1)
    while cursor in study_days:
        streak += 1
        cursor -= timedelta(days=1)

    tasks = Task.objects.filter(user=user)
    upcoming = Event.objects.filter(user=user, date__gte=today).order_by('date', 'start_time')[:5]
    due_soon = tasks.filter(completed=False, due_date__isnull=False,
                            due_date__lte=today + timedelta(days=3)).order_by('due_date')[:5]

    # Focus minutes per subject over the last 7 days
    week_start = today - timedelta(days=6)
    by_subject = (sessions.filter(created_at__date__gte=week_start)
                  .values('subject__name', 'subject__color')
                  .annotate(minutes=Sum('minutes')).order_by('-minutes'))
    next_exam = Event.objects.filter(user=user, date__gte=today, kind__in=['exam', 'deadline']) \
        .order_by('date', 'start_time').first()

    return Response({
        'today_minutes': week[-1]['minutes'],
        'daily_goal_minutes': profile.daily_goal_minutes,
        'total_minutes': sessions.aggregate(s=Sum('minutes'))['s'] or 0,
        'sessions_today': sessions.filter(created_at__date=today).count(),
        'streak': streak,
        'week': week,
        'tasks': {
            'total': tasks.count(),
            'active': tasks.filter(completed=False).count(),
            'done': tasks.filter(completed=True).count(),
            'done_today': tasks.filter(completed_at__date=today).count(),
            'overdue': tasks.filter(completed=False, due_date__lt=today).count(),
        },
        'notes_count': user.notes.count(),
        'due_soon': [{'id': t.id, 'title': t.title, 'due_date': t.due_date, 'priority': t.priority}
                     for t in due_soon],
        'upcoming_events': EventSerializer(upcoming, many=True).data,
        'by_subject': [{'name': r['subject__name'] or 'No subject', 'color': r['subject__color'] or '#9c7a62',
                        'minutes': r['minutes']} for r in by_subject],
        'next_exam': EventSerializer(next_exam).data if next_exam else None,
    })


# ---------------------------------------------------------------- analytics

RANGES = ('day', 'week', 'month', 'year', 'all')


def _month_add(d, n):
    m = d.month - 1 + n
    return d.replace(year=d.year + m // 12, month=m % 12 + 1, day=1)


def _buckets(range_name, today, first_day):
    """Returns (list of (key, label, start_date), period_start, period_end_exclusive, key_fn)."""
    if range_name == 'day':
        start = today
        buckets = [(h, f'{h:02d}:00', start) for h in range(24)]
        return buckets, start, today + timedelta(days=1), lambda dt: dt.hour
    if range_name in ('week', 'month'):
        n = 7 if range_name == 'week' else 30
        start = today - timedelta(days=n - 1)
        days = [start + timedelta(days=i) for i in range(n)]
        return [(d, d.isoformat(), d) for d in days], start, today + timedelta(days=1), lambda dt: dt.date()
    # year / all -> one bucket per month
    end_month = today.replace(day=1)
    if range_name == 'year':
        start_month = _month_add(end_month, -11)
    else:
        start_month = (first_day or today).replace(day=1)
    months = []
    m = start_month
    while m <= end_month:
        months.append(m)
        m = _month_add(m, 1)
    return ([((x.year, x.month), x.isoformat(), x) for x in months],
            start_month, today + timedelta(days=1), lambda dt: (dt.year, dt.month))


@api_view(['GET'])
def analytics(request):
    """
    GET /api/analytics/?range=day|week|month|year|all&subject=<id>|none
    Focus minutes in time buckets for the chosen range, plus totals and a comparison
    with the previous period of the same length.
    """
    user = request.user
    range_name = request.query_params.get('range', 'week')
    if range_name not in RANGES:
        range_name = 'week'
    subject = request.query_params.get('subject')

    sessions = StudySession.objects.filter(user=user).select_related('subject')
    tasks = Task.objects.filter(user=user)
    if subject == 'none':
        sessions, tasks = sessions.filter(subject__isnull=True), tasks.filter(subject__isnull=True)
    elif subject and subject.isdigit():
        sessions, tasks = sessions.filter(subject_id=int(subject)), tasks.filter(subject_id=int(subject))

    today = timezone.localdate()
    first = StudySession.objects.filter(user=user).order_by('created_at').first()
    first_day = timezone.localtime(first.created_at).date() if first else None
    buckets, start, end, key_fn = _buckets(range_name, today, first_day)

    in_range = [s for s in sessions.filter(created_at__date__gte=start - timedelta(days=1),
                                           created_at__date__lte=end)
                if start <= timezone.localtime(s.created_at).date() < end]
    totals = {key: 0 for key, _, _ in buckets}
    for s in in_range:
        k = key_fn(timezone.localtime(s.created_at))
        if k in totals:
            totals[k] += s.minutes
    series = [{'label': label, 'minutes': totals[key]} for key, label, _ in buckets]

    total = sum(totals.values())
    days_in_range = max(1, (end - start).days)
    best = max(series, key=lambda x: x['minutes']) if total else None

    previous_total = None
    if range_name != 'all':
        length = end - start
        p_start, p_end = start - length, start
        previous_total = sum(
            s.minutes for s in sessions.filter(created_at__date__gte=p_start - timedelta(days=1), created_at__date__lte=p_end)
            if p_start <= timezone.localtime(s.created_at).date() < p_end)

    # daily-goal hits (days in range where total focus reached the goal)
    goal = UserProfile.objects.get_or_create(user=user)[0].daily_goal_minutes
    per_day = {}
    for s in in_range:
        d = timezone.localtime(s.created_at).date()
        per_day[d] = per_day.get(d, 0) + s.minutes
    goal_days = sum(1 for v in per_day.values() if v >= goal)

    # breakdown by subject over the same period (ignores the subject filter)
    breakdown = {}
    for s in StudySession.objects.filter(user=user, created_at__date__gte=start - timedelta(days=1),
                                         created_at__date__lte=end).select_related('subject'):
        if not (start <= timezone.localtime(s.created_at).date() < end):
            continue
        key = s.subject_id or 0
        item = breakdown.setdefault(key, {'id': s.subject_id, 'name': s.subject.name if s.subject else 'No subject',
                                          'color': s.subject.color if s.subject else '#9a7860', 'minutes': 0})
        item['minutes'] += s.minutes

    done_in_range = tasks.filter(completed=True, completed_at__date__gte=start, completed_at__date__lt=end).count()

    return Response({
        'range': range_name,
        'subject': subject or None,
        'start': start.isoformat(),
        'end': (end - timedelta(days=1)).isoformat(),
        'series': series,
        'total_minutes': total,
        'sessions': len(in_range),
        'avg_minutes_per_day': round(total / days_in_range, 1),
        'active_days': len(per_day),
        'best': best,
        'previous_total': previous_total,
        'goal_minutes': goal,
        'goal_days': goal_days,
        'tasks_done': done_in_range,
        'tasks_total': tasks.count(),
        'tasks_completed_all_time': tasks.filter(completed=True).count(),
        'all_time_minutes': sessions.aggregate(s=Sum('minutes'))['s'] or 0,
        'by_subject': sorted(breakdown.values(), key=lambda x: -x['minutes']),
    })
