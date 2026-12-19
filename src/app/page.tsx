import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';

export default async function Home() {
    redirect((await getServerSession()) ? '/dashboard' : '/login');
}
