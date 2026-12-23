import type { Metadata } from 'next';
import { CustomerChat } from '@/components/CustomerChat';
import '../../styles/chat.css';

export const metadata: Metadata = { title: 'Delivery chat', robots: { index: false } };

export default async function Page({ params }: PageProps<'/c/[token]'>) {
  const { token } = await params;
  return <CustomerChat token={token} />;
}
