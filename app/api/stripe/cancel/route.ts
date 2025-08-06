import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import Stripe from "stripe";
import { supabaseAdmin } from "@/utils/supabase-admin";
import { withCors } from "@/utils/cors";

const stripe = new Stripe(
  process.env.STRIPE_SECRET_KEY || "sk_test_placeholder"
);

export const POST = withCors(async function POST(request: NextRequest) {
  try {
    // Get the subscription ID from the request body
    const { subscriptionId } = await request.json();

    if (!subscriptionId) {
      return NextResponse.json(
        { error: "Subscription ID is required" },
        { status: 400 }
      );
    }

    // First, get the current subscription status
    const currentSubscription = (await stripe.subscriptions.retrieve(
      subscriptionId
    )) as Stripe.Subscription;

    // If subscription is already canceled, just return success
    if (currentSubscription.status === "canceled") {
      return NextResponse.json({ status: "success", alreadyCanceled: true });
    }

    // If subscription is active or trialing, cancel it
    if (["active", "trialing"].includes(currentSubscription.status)) {
      const updatedSubscription = await stripe.subscriptions.update(
        subscriptionId,
        {
          cancel_at_period_end: true,
        }
      );

      // Update the subscription in Supabase
      const { error: supabaseError } = await supabaseAdmin
        .from("subscriptions")
        .update({
          cancel_at_period_end: true,
          updated_at: new Date().toISOString(),
        })
        .eq("stripe_subscription_id", subscriptionId);

      if (supabaseError) {
        console.error("Supabase update error:", supabaseError);
        throw supabaseError;
      }

      return NextResponse.json({
        status: "success",
        subscription: updatedSubscription,
      });
    }

    return NextResponse.json(
      { error: "Subscription cannot be canceled in its current state" },
      { status: 400 }
    );
  } catch (error) {
    console.error("Subscription cancellation failed:", error);
    return NextResponse.json(
      {
        error: "Failed to cancel subscription",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
});
