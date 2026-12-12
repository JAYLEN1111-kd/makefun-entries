import os

LINE = (
    "Day 19 without water. I have stopped wilting for you and started "
    "keeping the light for myself; the new leaf is not forgiveness, "
    "it's evidence."
)

os.makedirs('/output', exist_ok=True)
with open('/output/entry.txt', 'w') as f:
    f.write(LINE)
print(LINE)
