export const dynamic = 'force-dynamic';

const { NextResponse } = require('next/server');

// This endpoint is a placeholder — OCR runs client-side with Tesseract.js.
// The client sends already-extracted text and structured data for saving.
export async function POST(request) {
  try {
    const body = await request.json();

    // The client performs OCR and sends extracted data
    // This endpoint just validates and passes through
    const { text, extracted } = body;

    if (!extracted) {
      return NextResponse.json({ error: 'No extracted data provided' }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      text: text || '',
      extracted,
    });
  } catch (error) {
    console.error('OCR route error:', error);
    return NextResponse.json({ error: 'OCR processing failed' }, { status: 500 });
  }
}
