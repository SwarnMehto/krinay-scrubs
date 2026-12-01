import { NextRequest, NextResponse } from "next/server";
import { connectDatabase } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/require-admin";
import { changeReview } from "@/lib/review-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin();
    if (!admin) return NextResponse.json({ success: false, message: "Unauthorized." }, { status: 401 });
    if (request.headers.get("origin") !== request.nextUrl.origin) {
      return NextResponse.json({ success: false, message: "Invalid origin." }, { status: 403 });
    }
    const { id } = await context.params;
    if (!/^[a-f\d]{24}$/i.test(id)) return NextResponse.json({ success: false, message: "Invalid review ID." }, { status: 400 });
    await connectDatabase();
    const changed = await changeReview(id, "delete", admin.session.adminId);
    if (!changed) return NextResponse.json({ success: false, message: "Review not found or already deleted." }, { status: 404 });
    return NextResponse.json({ success: true, message: "Review deleted." });
  } catch {
    console.error("[REVIEW_DELETE_ERROR] Unable to delete review.");
    return NextResponse.json({ success: false, message: "Unable to delete review." }, { status: 500 });
  }
}
