import os

LINE = (
    "★★☆☆☆: He tips generously, but at 2:47 a.m. he paid $19.99 for "
    "a sleep app, then stayed awake reviewing it; I'm the only witness "
    "to the three subscriptions he's never opened."
)

os.makedirs('/output', exist_ok=True)
with open('/output/entry.txt', 'w') as f:
    f.write(LINE)
print(LINE)
