from sklearn.feature_extraction.text import TfidfVectorizer
import numpy as np

questions = [
    "What is cache memory",
    "What is virtual memory",
    "What is image processing"
]

vectorizer = TfidfVectorizer()

X = vectorizer.fit_transform(questions)

print("Vocabulary:")
print(vectorizer.get_feature_names_out())

print("IDF values:")
print(np.round(vectorizer.idf_, 3))

print("TF-IDF matrix:")
print(np.round(X.toarray(), 3))