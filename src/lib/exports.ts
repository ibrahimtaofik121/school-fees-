import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { formatCurrency } from './calculations';
import { PaymentRecord, SchoolSettings } from '@/src/types/finance';

function renderArabicTextDataUrl(text: string): { dataUrl: string; widthPt: number; heightPt: number } | null {
  const trimmed = text.trim();
  if (!trimmed || typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    const scale = 2;
    const width = 360 * scale;
    const height = 28 * scale;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, width, height);
    ctx.font = `600 ${15 * scale}px "Noto Naskh Arabic", Tahoma, Arial, sans-serif`;
    ctx.fillStyle = '#E2E8F0';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    ctx.textAlign = 'left';
    ctx.fillText(trimmed, 0, height / 2);
    return {
      dataUrl: canvas.toDataURL('image/png'),
      widthPt: 220,
      heightPt: 17,
    };
  } catch {
    return null;
  }
}

export function exportPaymentReceiptPdf(params: {
  payment: PaymentRecord;
  settings: SchoolSettings;
  remainingBalance: number;
  logoDataUrl?: string;
}) {
  const { payment, settings, remainingBalance, logoDataUrl } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const currency = settings.currencySymbol || '₦';

  // Header band
  doc.setFillColor(15, 41, 74);
  doc.rect(0, 0, 595, 114, 'F');

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'JPEG', 40, 24, 62, 62);
    } catch {
      // Fallback if image format cannot be embedded
    }
  }

  const textX = logoDataUrl ? 116 : 40;
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.setFont('helvetica', 'bold');
  doc.text(settings.schoolName, textX, 38);

  const arabicImg = settings.schoolNameArabic ? renderArabicTextDataUrl(settings.schoolNameArabic) : null;
  if (arabicImg) {
    try {
      doc.addImage(arabicImg.dataUrl, 'PNG', textX, 43, arabicImg.widthPt, arabicImg.heightPt);
    } catch {
      // Ignore canvas render errors
    }
  }

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(settings.motto || 'Official Bursary Receipt', textX, arabicImg ? 74 : 58);
  doc.text(`${settings.address} | ${settings.phone}`, textX, arabicImg ? 90 : 74);

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('PAYMENT RECEIPT', 555, 44, { align: 'right' });
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`Receipt No: ${payment.receiptNumber}`, 555, 62, { align: 'right' });
  doc.text(`Status: ${payment.status}`, 555, 78, { align: 'right' });

  // Details block
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Student & Transaction Details', 40, 142);

  autoTable(doc, {
    startY: 154,
    theme: 'grid',
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    styles: { fontSize: 10, cellPadding: 8, textColor: [15, 23, 42] },
    body: [
      ['Student Name', payment.studentName, 'Admission Number', payment.admissionNumber],
      ['Class / Grade', payment.className, 'Academic Session', `${payment.academicSessionName} (${payment.term})`],
      ['Fee Category', payment.feeCategory, 'Payment Date', payment.paymentDate],
      ['Payment Method', payment.paymentMethod, 'Reference No.', payment.referenceNumber],
      ['Recorded By', payment.recordedByName, 'Notes', payment.notes || '—'],
    ],
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 360;

  // Financial Summary Box
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.rect(40, finalY + 24, 515, 76, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text('AMOUNT PAID THIS INSTALLMENT', 60, finalY + 48);
  doc.text('REMAINING BALANCE (TERM)', 320, finalY + 48);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 41, 74);
  doc.text(formatCurrency(payment.amountPaid, currency), 60, finalY + 76);

  doc.setTextColor(remainingBalance > 0 ? 180 : 22, remainingBalance > 0 ? 83 : 163, remainingBalance > 0 ? 9 : 74);
  doc.text(
    remainingBalance > 0 ? formatCurrency(remainingBalance, currency) : `${currency}0 (Cleared)`,
    320,
    finalY + 76
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated on ${new Date().toLocaleString()} · Verified Bursary Record`,
    40,
    finalY + 132
  );

  doc.save(`Receipt_${payment.receiptNumber}_${payment.admissionNumber}.pdf`);
}

export function exportTableToPdf(params: {
  title: string;
  subtitle: string;
  schoolName: string;
  columns: string[];
  rows: (string | number)[][];
  summaryLines?: string[];
  filename: string;
}) {
  const { title, subtitle, schoolName, columns, rows, summaryLines, filename } = params;
  const doc = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 41, 74);
  doc.text(schoolName, 40, 42);

  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(title, 40, 62);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle, 40, 78);

  autoTable(doc, {
    startY: 94,
    head: [columns],
    body: rows,
    theme: 'striped',
    headStyles: { fillColor: [15, 41, 74], textColor: [255, 255, 255], fontSize: 9 },
    styles: { fontSize: 8.5, cellPadding: 6 },
  });

  if (summaryLines && summaryLines.length > 0) {
    const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 120;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    summaryLines.forEach((line, idx) => {
      doc.text(line, 40, finalY + 24 + idx * 16);
    });
  }

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function exportTableToExcel(params: {
  sheetName: string;
  columns: string[];
  rows: (string | number)[][];
  filename: string;
}) {
  const { sheetName, columns, rows, filename } = params;
  const worksheet = XLSX.utils.aoa_to_sheet([columns, ...rows]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}
