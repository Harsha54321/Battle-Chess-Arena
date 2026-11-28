import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0017_dailychallengesettings'),
    ]

    operations = [
        migrations.AddField(
            model_name='playerprofile',
            name='premium_until',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='playerprofile',
            name='premium_plan',
            field=models.CharField(blank=True, default='', max_length=20),
        ),
        migrations.AddField(
            model_name='gamematch',
            name='end_reason',
            field=models.CharField(blank=True, default='', max_length=20),
        ),
        migrations.AddField(
            model_name='gamematch',
            name='time_control_ms',
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddField(
            model_name='gamematch',
            name='white_ms',
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddField(
            model_name='gamematch',
            name='black_ms',
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddField(
            model_name='gamematch',
            name='clock_side',
            field=models.CharField(blank=True, default='', max_length=1),
        ),
        migrations.AddField(
            model_name='gamematch',
            name='clock_started_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='gamematch',
            name='awaiting_press',
            field=models.CharField(blank=True, default='', max_length=1),
        ),
        migrations.CreateModel(
            name='ThreeDGameAccess',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('free', models.BooleanField(default=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('match', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='three_d_accesses', to='api.gamematch')),
                ('player', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='three_d_accesses', to='api.playerprofile')),
            ],
        ),
        migrations.AddConstraint(
            model_name='threedgameaccess',
            constraint=models.UniqueConstraint(fields=('player', 'match'), name='unique_player_match_three_d'),
        ),
        migrations.CreateModel(
            name='PaymentRecord',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('plan', models.CharField(max_length=20)),
                ('amount_paise', models.PositiveIntegerField()),
                ('currency', models.CharField(default='INR', max_length=3)),
                ('method', models.CharField(max_length=20)),
                ('method_label', models.CharField(max_length=60)),
                ('reference', models.CharField(max_length=24, unique=True)),
                ('is_demo', models.BooleanField(default=True)),
                ('premium_until', models.DateTimeField()),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('player', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='payments', to='api.playerprofile')),
            ],
            options={
                'ordering': ['-created_at', '-id'],
            },
        ),
    ]
