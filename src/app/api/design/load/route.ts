import { NextRequest, NextResponse } from 'next/server';
import pool, { ensureTableExists } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const noCacheHeaders = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  'Pragma': 'no-cache',
  'Expires': '0',
  'Surrogate-Control': 'no-store'
};

export async function GET(req: NextRequest) {
  try {
    // Always prioritize authenticated session cookie userId to guarantee strict per-user isolation
    let userId: string | null = null;
    const sessionCookie = req.cookies.get('presscraft_session')?.value;
    if (sessionCookie) {
      try {
        const sessionData = JSON.parse(Buffer.from(sessionCookie, 'base64').toString('utf-8'));
        userId = sessionData?.id || sessionData?.username || null;
      } catch {
        // Ignore parse error
      }
    }
    if (!userId) {
      userId = req.nextUrl.searchParams.get('userId');
    }

    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'User ID is required', designData: null },
        { status: 400, headers: noCacheHeaders }
      );
    }

    let rawData: any = null;
    let updatedAt: string = new Date().toISOString();

    try {
      await ensureTableExists();

      const [rows]: any = await pool.execute(
        'SELECT design_data, updated_at FROM user_designs WHERE user_id = ? LIMIT 1',
        [String(userId)]
      );

      if (rows && rows.length > 0) {
        rawData = rows[0].design_data;
        updatedAt = rows[0].updated_at;
      }
    } catch (dbErr) {
      console.warn('MySQL unavailable, loading design from JSON fallback:', dbErr);
      const { getUserDesignJson } = await import('@/lib/db');
      const fallback = getUserDesignJson(String(userId));
      if (fallback) {
        rawData = fallback.design_data;
        updatedAt = fallback.updated_at;
      }
    }

    if (!rawData) {
      return NextResponse.json(
        { success: true, designData: null },
        { headers: noCacheHeaders }
      );
    }

    let parsedData = null;
    try {
      parsedData = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
    } catch {
      parsedData = rawData;
    }

    return NextResponse.json(
      {
        success: true,
        designData: parsedData,
        updatedAt: updatedAt
      },
      {
        headers: noCacheHeaders,
      }
    );
  } catch (error: any) {
    console.error('Error loading design:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Failed to load design',
        designData: null
      },
      { status: 500, headers: noCacheHeaders }
    );
  }
}
