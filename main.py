import os

LINE = (
    'refactor: renamed everything for clarity, moved the bugs to '
    'better-named files, tests pass, please do not ask what '
    'auth_v2_final2 does'
)

os.makedirs('/output', exist_ok=True)
with open('/output/entry.txt', 'w') as f:
    f.write(LINE)
print(LINE)
