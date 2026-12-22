from flask import Flask, request, jsonify
from ml.answer_engine import answer_mcq

app = Flask(__name__)


@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "message": "MCQ Pilot API is running"
    })


@app.route("/answer", methods=["POST"])
def answer():

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON"}), 400

    question = data.get("question")
    options = data.get("options")

    if not isinstance(question, str) or not question.strip():
        return jsonify({"error": "Invalid question"}), 400

    if (
        not isinstance(options, list)
        or len(options) != 4
        or not all(isinstance(o, str) and o.strip() for o in options)
    ):
        return jsonify({"error": "Four valid options required"}), 400

    try:
        result = answer_mcq(question, options)

        if result not in ["A", "B", "C", "D"]:
            return jsonify({"error": "Invalid AI response"}), 502

        return jsonify({"answer": result})

    except Exception:
        app.logger.exception("AI request failed")
        return jsonify({"error": "AI service unavailable"}), 502


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)