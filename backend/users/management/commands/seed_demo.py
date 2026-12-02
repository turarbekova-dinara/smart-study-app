"""python manage.py seed_demo  →  creates user demo / demo12345 with sample data."""
import random
from datetime import time, timedelta

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand
from django.utils import timezone

from calendar_app.models import Event
from focus.models import StudySession
from notes.models import Note
from tasks.models import Subject, Task


class Command(BaseCommand):
    help = 'Create a demo account with sample subjects, tasks, notes, events and focus sessions.'

    def add_arguments(self, parser):
        parser.add_argument('--username', default='demo')
        parser.add_argument('--password', default='demo12345')

    def handle(self, *args, **opts):
        User.objects.filter(username=opts['username']).delete()
        user = User.objects.create_user(opts['username'], password=opts['password'])
        user.profile.display_name = 'Demo Student'
        user.profile.save()

        today = timezone.localdate()
        subjects = {
            name: Subject.objects.create(user=user, name=name, color=color)
            for name, color in [('Web Development', '#338ced'), ('Machine Learning', '#e76624'),
                                ('Calculus', '#00a888'), ('Databases', '#d28e05')]
        }

        tasks = [
            ('Finish Angular routing for Smart Study', 'Web Development', 'high', 0, False),
            ('Write DRF serializers + tests', 'Web Development', 'medium', 2, False),
            ('Read chapter 4: Logistic regression', 'Machine Learning', 'medium', 1, False),
            ('Quiz 4 preparation', 'Machine Learning', 'high', 3, False),
            ('Integrals problem set #7', 'Calculus', 'low', 5, False),
            ('Normalize schema to 3NF', 'Databases', 'medium', -1, False),
            ('Install PostgreSQL locally', 'Databases', 'low', None, True),
            ('Watch lecture on JWT vs Token auth', 'Web Development', 'low', None, True),
        ]
        task_objs = []
        for title, subj, prio, due, done in tasks:
            t = Task.objects.create(
                user=user, title=title, subject=subjects[subj], priority=prio,
                due_date=today + timedelta(days=due) if due is not None else None,
                completed=done, completed_at=timezone.now() if done else None)
            task_objs.append(t)

        Note.objects.create(user=user, subject=subjects['Machine Learning'], color='blue', pinned=True,
                            title='Bias vs variance',
                            content='High bias → underfitting (model too simple).\n'
                                    'High variance → overfitting (model too complex).\n'
                                    'Fix: regularization, more data, cross-validation.')
        Note.objects.create(user=user, subject=subjects['Web Development'], color='violet',
                            title='Angular signals cheat-sheet',
                            content='signal(0) · computed(() => …) · effect(() => …)\n'
                                    'Zoneless apps re-render when a signal changes.')
        Note.objects.create(user=user, subject=subjects['Databases'], color='green',
                            title='Normal forms',
                            content='1NF: atomic values\n2NF: no partial dependency\n3NF: no transitive dependency')
        Note.objects.create(user=user, color='yellow', title='Exam week plan',
                            content='Mon – ML\nWed – Calculus\nFri – Web Dev defense',
                            link='https://www.youtube.com/watch?v=oUmVFHlwZsI')

        events = [
            ('ML lecture', 0, time(10, 0), time(11, 50), 'class'),
            ('Group project sync', 1, time(18, 0), time(19, 0), 'study'),
            ('ML Quiz 4', 3, time(9, 0), time(10, 0), 'exam'),
            ('Web Dev project defense', 6, time(14, 0), time(15, 0), 'deadline'),
            ('Gym', 2, time(20, 0), time(21, 0), 'personal'),
        ]
        for title, d, s, e, kind in events:
            Event.objects.create(user=user, title=title, date=today + timedelta(days=d),
                                 start_time=s, end_time=e, kind=kind)

        rnd = random.Random(42)
        for offset in range(0, 9):
            for _ in range(rnd.randint(1, 4)):
                s = StudySession.objects.create(
                    user=user, minutes=rnd.choice([25, 25, 50, 30]),
                    subject=rnd.choice(list(subjects.values())),
                    task=rnd.choice(task_objs[:6]))
                StudySession.objects.filter(pk=s.pk).update(
                    created_at=timezone.now() - timedelta(days=offset, hours=rnd.randint(0, 3)))

        self.stdout.write(self.style.SUCCESS(
            f"Demo user ready → username: {opts['username']}  password: {opts['password']}"))
