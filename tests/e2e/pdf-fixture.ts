// Two original ASCII-only pages. Object offsets and stream lengths are bytes.
export function fictionalPdf() {
  const pages = ["Cove survey", "Harbour findings"];
  const objects = [ "<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>" ];
  for (const [i, label] of pages.entries()) {
    const body = "BT /F1 18 Tf 20 160 Td (" + label + ") Tj ET";
    objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 7 0 R >> >> /Contents " + (4 + 2 * i) + " 0 R >>",
      "<< /Length " + body.length + " >>\nstream\n" + body + "\nendstream");
  }
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  let data = "%PDF-1.4\n";
  const offsets = ["0000000000 65535 f \n"];
  for (const [i, object] of objects.entries()) {
    offsets.push(String(data.length).padStart(10, "0") + " 00000 n \n");
    data += (i + 1) + " 0 obj\n" + object + "\nendobj\n";
  }
  const start = data.length;
  return Buffer.from(data + "xref\n0 8\n" + offsets.join("") + "trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n" + start + "\n%%EOF\n");
}
