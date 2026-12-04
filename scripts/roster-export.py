#!/usr/bin/env python3
"""Build an .xlsx marks sheet or group roster from a JSON payload.

Usage: python3 roster-export.py <input.json> <output.xlsx>

The payload is a flat, render-ready table:
  {
    "title":   "optional report title (merged across the top row)",
    "headers": ["No.", "Programme", ...],
    "rows":    [[1, "BSc CS", ...], ...]
  }
"""
import json
import sys

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font
from openpyxl.utils import get_column_letter


def main() -> None:
    if len(sys.argv) < 3:
        print("usage: roster-export.py <input.json> <output.xlsx>", file=sys.stderr)
        sys.exit(2)

    with open(sys.argv[1], encoding="utf-8") as fh:
        data = json.load(fh)

    title = data.get("title")
    headers = data.get("headers", [])
    rows = data.get("rows", [])

    wb = Workbook()
    ws = wb.active
    ws.title = "Marks Sheet" if title else "Roster"

    start_row = 1
    if title:
        ws.append([title])
        ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=max(len(headers), 1))
        title_cell = ws.cell(row=1, column=1)
        title_cell.font = Font(bold=True, size=14)
        title_cell.alignment = Alignment(horizontal="center", vertical="center")
        start_row = 2

    if headers:
        ws.append(headers)
        for cell in ws[start_row]:
            cell.font = Font(bold=True)

    for r in rows:
        ws.append(["" if v is None else v for v in r])

    ncols = max(len(headers), max((len(r) for r in rows), default=0), 1)
    for c in range(1, ncols + 1):
        width = 8
        if headers:
            width = max(width, len(str(headers[c - 1])) + 2)
        for r in rows:
            if c <= len(r):
                width = max(width, len(str(r[c - 1])) + 2)
        ws.column_dimensions[get_column_letter(c)].width = min(width, 44)

    wb.save(sys.argv[2])
    print(sys.argv[2])


if __name__ == "__main__":
    main()
