import os

LINE = (
    "Your session has expired. Everything you typed is gone, "
    "but don't worry: we kept the one thing you didn't need, "
    "the login screen."
)

os.makedirs('/output', exist_ok=True)
with open('/output/entry.txt', 'w') as f:
    f.write(LINE)
print(LINE)
