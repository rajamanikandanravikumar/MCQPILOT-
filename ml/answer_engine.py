import os
from dotenv import load_dotenv
from groq import Groq

load_dotenv(override=True)

api_key = os.getenv("GROQ_API_KEY")

if not api_key:
    raise ValueError("API key not found")

client = Groq(api_key=api_key)


def answer_mcq(question, options):

    prompt = f"""
    Answer the following multiple-choice question.

    Question: {question}

    Options:
    A. {options[0]}
    B. {options[1]}
    C. {options[2]}
    D. {options[3]}

    Return only the correct option letter.
    Do not provide explanations.
    """

    response = client.chat.completions.create(
        model="openai/gpt-oss-120b",
        messages=[
            {
                "role": "user",
                "content": prompt
            }
        ]
    )

    answer = response.choices[0].message.content.strip()

    return answer


if __name__ == "__main__":

    test_cases = [
        {
            "question": "Which method is called when an Android Activity is first created?",
            "options": ["onStop", "onCreate", "onPause", "onDestroy"],
            "answer": "B"
        },
        {
            "question": "Which filter is effective against salt and pepper noise?",
            "options": ["Gaussian", "Mean", "Median", "Laplacian"],
            "answer": "C"
        },
        {
            "question": "Which component performs arithmetic operations in a CPU?",
            "options": ["ALU", "RAM", "Cache", "Control Unit"],
            "answer": "A"
        },
        {
            "question": "Which UX technique groups information into categories using cards?",
            "options": ["Prototyping", "Wireframing", "Sketching", "Card Sorting"],
            "answer": "D"
        }
    ]

    correct = 0

    for test in test_cases:

        result = answer_mcq(test["question"], test["options"])

        print("Question:", test["question"])
        print("Expected:", test["answer"])
        print("Predicted:", result)

        if result == test["answer"]:
            correct += 1

        print("--------------------")

    accuracy = (correct / len(test_cases)) * 100

    print("Accuracy:", accuracy, "%")