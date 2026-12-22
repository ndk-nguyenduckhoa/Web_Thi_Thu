/** Chuẩn hóa chuỗi để tìm kiếm tiếng Việt không phân biệt dấu / hoa thường. */
export function normalizeSearchText(input: string | null | undefined): string {
  if (!input) return "";
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Khớp khi MỌI từ khóa (cách nhau bởi khoảng trắng) đều xuất hiện trong haystack. */
export function matchesSearch(haystack: string, query: string): boolean {
  const q = normalizeSearchText(query);
  if (!q) return true;
  const h = normalizeSearchText(haystack);
  return q.split(" ").every((token) => h.includes(token));
}
