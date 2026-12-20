import { redirect } from "next/navigation";

/** Home = clean chat screen (ChatGPT/Claude style). */
export default function HomePage() {
  redirect("/chat");
}
