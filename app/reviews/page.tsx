import ReviewsClient from "./reviews-client";
import { Suspense } from "react";

export default function ReviewsPage() {
  return <Suspense fallback={<p>Loading reviews...</p>}><ReviewsClient /></Suspense>;
}
