from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("runs", "0003_runcase_parameters"),
    ]

    operations = [
        migrations.AddField(
            model_name="runcase",
            name="rows",
            field=models.JSONField(blank=True, null=True),
        ),
    ]
