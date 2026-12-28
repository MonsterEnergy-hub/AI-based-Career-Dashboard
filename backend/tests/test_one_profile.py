from app.models.profile import CareerProfile
from app.services.dashboard_chat import compact_context, search_context
from app.services.prompt_generator import _compact_ikigai
from app.api.routes.ikigai import _build_payload
from test_claude_code import TestingSession, clean, client, override_get_db  # noqa: F401


def test_earlier_ikigai_answers_count_until_the_questionnaire_is_filled():
    old = {"what_i_love": "Kurse planen", "what_can_be_paid_for": "Kurse leiten"}
    assert _compact_ikigai(old) == {"enjoy": "Kurse planen", "paid_for": "Kurse leiten"}
    assert _compact_ikigai({**old, "interview": {"answers": {"q01": ""}}})["enjoy"] == "Kurse planen"
    assert "enjoy" not in _compact_ikigai({**old, "interview": {"answers": {"q01": "Neu"}}})
    assert _compact_ikigai({**old, "enjoy": ["Lehren"]})["enjoy"] == ["Lehren"]


def test_interests_values_and_environment_reach_chat_and_search():
    db = TestingSession()
    db.query(CareerProfile).delete()
    db.add(CareerProfile(interests=["Bildung"], values=["Sinn"], ikigai={"preferred_environment": "Klare Ziele"}, preferences={}, ai_reviewed_for_context=True))
    db.commit()
    context = compact_context(db)
    for part in (context, search_context(context)):
        assert part["interessen"] == ["Bildung"] and part["werte"] == ["Sinn"] and part["praeferenzen"]["preferred_environment"] == "Klare Ziele"
    db.query(CareerProfile).delete()
    db.commit()
    db.close()


def test_profile_replaces_the_same_answer_from_the_questionnaire():
    db = TestingSession()
    db.query(CareerProfile).delete()
    interview = {"answers": {"q01": "Ja"}, "completed": True, "demographics": {"region": "Bern", "experience_context": "Alt", "current_situation": "Angestellt"}}
    profile = CareerProfile(ikigai={"interview": interview}, preferences={"location": "Zürich"}, work_history=[])
    db.add(profile)
    db.commit()
    assert _build_payload(db)[1]["career_relevant_context"] == {"experience_context": "Alt", "current_situation": "Angestellt"}
    db.query(CareerProfile).delete()
    db.commit()
    db.close()
