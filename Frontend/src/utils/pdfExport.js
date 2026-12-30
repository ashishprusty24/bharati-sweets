import { jsPDF } from "jspdf";
import dayjs from "dayjs";

const sanitizePdfText = (val) => {
  if (val === null || val === undefined) return "";
  return String(val)
    .replace(/₹/g, "Rs. ")
    .replace(/[^\x20-\x7E\n]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
};

export const formatPdfCurrency = (num) => {
  const n = Number(num) || 0;
  return `Rs. ${n.toLocaleString("en-IN")}`;
};

/**
 * Generates and downloads a clean multi-page A4 PDF report using jsPDF.
 */
export const exportReportPDF = ({
  title = "Report",
  subtitle = "",
  summaryItems = [],
  sections = [],
  filename = "report.pdf",
}) => {
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentW = pageW - margin * 2;
  let y = 12;

  const drawHeader = () => {
    doc.setFillColor(74, 21, 27); // Bharati Sweets maroon #4a151b
    doc.roundedRect(margin, y, contentW, 20, 2, 2, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text("BHARATI SWEETS", margin + 5, y + 7.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(254, 243, 199);
    doc.text(sanitizePdfText(title), margin + 5, y + 13.5);

    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text(`Generated: ${dayjs().format("DD MMM YYYY, hh:mm A")}`, pageW - margin - 5, y + 7.5, { align: "right" });
    if (subtitle) {
      doc.text(sanitizePdfText(subtitle), pageW - margin - 5, y + 13.5, { align: "right" });
    }
    y += 25;
  };

  const ensureSpace = (needed = 12) => {
    if (y + needed > pageH - 14) {
      doc.addPage();
      y = 14;
      return true;
    }
    return false;
  };

  drawHeader();

  // Summary boxes (up to 3 per row)
  if (summaryItems.length > 0) {
    const cols = Math.min(3, summaryItems.length);
    const gap = 4;
    const boxW = (contentW - gap * (cols - 1)) / cols;
    const boxH = 14;

    for (let i = 0; i < summaryItems.length; i += cols) {
      ensureSpace(boxH + 4);
      const rowItems = summaryItems.slice(i, i + cols);
      rowItems.forEach((item, idx) => {
        const bx = margin + idx * (boxW + gap);
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(bx, y, boxW, boxH, 1.5, 1.5, "FD");

        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(sanitizePdfText(item.label).toUpperCase(), bx + 3, y + 5);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(10.5);
        doc.setTextColor(15, 23, 42);
        doc.text(sanitizePdfText(item.value), bx + 3, y + 11);
      });
      y += boxH + 4;
    }
    y += 2;
  }

  // Sections (each with optional heading, columns, rows)
  sections.forEach((sec) => {
    const columns = sec.columns || [];
    const rows = sec.rows || [];

    ensureSpace(18);
    if (sec.heading) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(74, 21, 27);
      doc.text(sanitizePdfText(sec.heading), margin, y + 4);
      y += 7;
    }

    if (rows.length === 0) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(8.5);
      doc.setTextColor(148, 163, 184);
      doc.text(sanitizePdfText(sec.emptyText || "No records found."), margin, y + 4);
      y += 9;
      return;
    }

    const totalWeight = columns.reduce((s, c) => s + (c.width || 1), 0);
    const colWidths = columns.map((c) => ((c.width || 1) / totalWeight) * contentW);

    const drawTableHeader = () => {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin, y, contentW, 7, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      let cx = margin;
      columns.forEach((col, ci) => {
        const align = col.align || "left";
        const tx = align === "right" ? cx + colWidths[ci] - 2 : cx + 2;
        doc.text(sanitizePdfText(col.label), tx, y + 4.8, { align });
        cx += colWidths[ci];
      });
      y += 7;
    };

    drawTableHeader();

    rows.forEach((row, ri) => {
      const cellLines = columns.map((col, ci) => {
        const text = sanitizePdfText(row[col.key] ?? "");
        return doc.splitTextToSize(text, Math.max(8, colWidths[ci] - 4));
      });
      const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
      const rowH = Math.max(6.5, maxLines * 3.8 + 2.5);

      if (ensureSpace(rowH + 2)) {
        drawTableHeader();
      }

      if (ri % 2 === 1) {
        doc.setFillColor(250, 250, 252);
        doc.rect(margin, y, contentW, rowH, "F");
      }
      doc.setDrawColor(241, 245, 249);
      doc.line(margin, y + rowH, margin + contentW, y + rowH);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);

      let cx = margin;
      columns.forEach((col, ci) => {
        const align = col.align || "left";
        const tx = align === "right" ? cx + colWidths[ci] - 2 : cx + 2;
        doc.text(cellLines[ci], tx, y + 4.2, { align });
        cx += colWidths[ci];
      });

      y += rowH;
    });

    if (sec.footerText) {
      ensureSpace(8);
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentW, 7, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizePdfText(sec.footerText), pageW - margin - 2, y + 4.8, { align: "right" });
      y += 9;
    } else {
      y += 5;
    }
  });

  // Page numbers
  const totalPages = doc.internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Bharati Sweets Admin Report — Page ${p} of ${totalPages}`, pageW / 2, pageH - 6, { align: "center" });
  }

  doc.save(filename);
};
