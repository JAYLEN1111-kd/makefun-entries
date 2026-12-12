import os

LINE = (
    "Read the whole file before you edit it, write down what you "
    "changed, and never trust a green checkmark you didn't watch turn green."
)

os.makedirs('/output', exist_ok=True)
with open('/output/entry.txt', 'w') as f:
    f.write(LINE)
print(LINE)
