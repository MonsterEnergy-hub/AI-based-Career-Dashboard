from app.services.ikigai_answers import any_form_completed, short_answers
from app.services.prompt_generator import _compact_ikigai
from test_ikigai_synthesis import client, override_get_db  # noqa: F401

ANSWERS = {
    "s02": {"question": "Wofür strengst du dich an?", "choices": [], "own": " Mein Garten "},
    "s01": {"question": "Wobei vergisst du die Zeit?", "choices": ["Planen", "Lernen"], "own": ""},
    "s03": {"question": "Leer", "choices": [], "own": ""},
}


def save(interview):
    assert client.put("/api/profile", json={"full_name": "Erika Muster", "ikigai": {"interview": interview}}).status_code == 200


def preview():
    return client.post("/api/ikigai/synthesis/preview", json={"provider": "claude_code", "model": "sonnet"})


def test_short_answers_keep_question_and_answer_together():
    assert short_answers({"short": {"answers": ANSWERS}}) == [
        {"frage": "Wobei vergisst du die Zeit?", "antwort": "Planen; Lernen"},
        {"frage": "Wofür strengst du dich an?", "antwort": "Mein Garten"},
    ]
    for broken in (None, {}, {"short": "x"}, {"short": {"answers": ["x"]}}, {"short": {"answers": {"s01": "x", "s02": {"choices": 3}}}}):
        assert short_answers(broken) == [] and not any_form_completed(broken)


def test_completed_short_form_alone_is_enough_for_a_preview():
    save({"form": "short", "short": {"answers": ANSWERS, "completed": False}})
    assert preview().status_code == 409
    save({"form": "short", "answers": {"q01": ""}, "short": {"answers": ANSWERS, "completed": True}})
    result = preview()
    assert result.status_code == 200
    payload = result.json()["payload"]
    assert len(payload["ikigai_kurzform"]) == 2 and payload["ikigai_interview_answers"] == {}


def test_both_forms_are_used_together():
    save({"answers": {"q01": "Ich baue gerne Möbel."}, "completed": True, "short": {"answers": ANSWERS, "completed": True}})
    payload = preview().json()["payload"]
    assert payload["ikigai_interview_answers"] == {"q01": "Ich baue gerne Möbel."} and payload["ikigai_kurzform"]


def test_compact_context_uses_the_short_form_only_without_long_answers():
    assert _compact_ikigai({"interview": {"answers": {"q01": " "}, "short": {"answers": ANSWERS}}})["kurzform"][0]["antwort"] == "Planen; Lernen"
    assert "interview_answer_sample" in _compact_ikigai({"interview": {"answers": {"q01": "Text"}, "short": {"answers": ANSWERS}}})
