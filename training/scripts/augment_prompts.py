"""Sinh prompt để nhờ LLM tạo biến thể tin lừa đảo (không gắn với nhà cung cấp nào).
Cách dùng: chạy script → dán từng prompt trong prompts.jsonl vào LLM → lưu kết quả thành
data/raw/synthetic_<ngày>.csv với source=synthetic và group_id = id mẫu gốc → NGƯỜI kiểm tra lại."""
import json

import pandas as pd
from _paths import DATA

TEMPLATE = """Bạn là trợ lý tạo dữ liệu huấn luyện cho hệ thống CHỐNG lừa đảo.
Dựa vào tin nhắn lừa đảo mẫu dưới đây, viết {n} biến thể tiếng Việt khác nhau, giữ nguyên thủ đoạn
nhưng thay đổi: thương hiệu/cơ quan, số tiền, cách xưng hô, độ dài; có ít nhất 2 biến thể viết
không dấu hoặc teencode. KHÔNG dùng số điện thoại, số tài khoản, tên miền có thật.
Trả về CSV với cột: text

Loại lừa đảo: {category}
Tin mẫu: "{text}"
"""


def main(n: int = 5) -> None:
    df = pd.read_csv(DATA / "processed" / "all.csv")
    seeds = df[(df["label"] == 1) & (df["source"] != "synthetic")]
    out = DATA / "prompts.jsonl"
    with out.open("w", encoding="utf-8") as f:
        for _, r in seeds.iterrows():
            f.write(json.dumps({"group_id": r["group_id"], "category": r["category"],
                                "prompt": TEMPLATE.format(n=n, category=r["category"], text=r["text"])},
                               ensure_ascii=False) + "\n")
    print(f"Đã ghi {len(seeds)} prompt vào {out}")


if __name__ == "__main__":
    main()
