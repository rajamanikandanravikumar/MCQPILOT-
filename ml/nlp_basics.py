from sklearn.feature_extraction.text import CountVectorizer

questions = [
    "What is cache memory",
    "What is virtual memory",
    "What is image processing"
]

vectorizer = CountVectorizer()

X = vectorizer.fit_transform(questions)

print("Vocabulary:")
print(vectorizer.get_feature_names_out())

print("Numerical representation:")
print(X.toarray())