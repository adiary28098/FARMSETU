import { MessageThread } from "@/components/message-thread";

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MessageThread conversationId={id} />;
}
