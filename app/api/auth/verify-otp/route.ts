import {
  NextRequest,
  NextResponse,
} from "next/server";

import {
  verifyOtp,
} from "@/lib/auth/otp";
import { createVerificationProof } from "@/lib/auth/verification-proof";

export const runtime = "nodejs";
export const dynamic =
  "force-dynamic";

type RequestBody = {
  identifier?: string;
  otp?: string;
  otpToken?: string;
};

export async function POST(
  request: NextRequest,
) {
  try {
    const body =
      (await request.json()) as RequestBody;

    const identifier =
      body.identifier?.trim() ??
      "";

    const otp =
      body.otp?.trim() ??
      "";

    if (
      !identifier ||
      !otp
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Identifier and OTP are required.",
        },
        {
          status: 400,
        },
      );
    }

    const result =
      await verifyOtp({
        rawIdentity:
          identifier,

        code: otp,

        otpToken:
          body.otpToken ??
          "",
      });

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message:
            "OTP invalid ya expire ho gaya hai.",
        },
        {
          status: 400,
        },
      );
    }

    const verificationProof = createVerificationProof(
      result.identity.value,
      result.identity.type,
    );

    return NextResponse.json({
      success: true,

      message:
        "OTP verified successfully.",

      identity:
        result.identity.value,

      identityType:
        result.identity.type,

      verificationProof,
    });
  } catch (error) {
    console.error(
      "Verify OTP error:",
      error,
    );

    return NextResponse.json(
      {
        success: false,

        message:
          error instanceof Error
            ? error.message
            : "OTP verification failed.",
      },
      {
        status: 500,
      },
    );
  }
}