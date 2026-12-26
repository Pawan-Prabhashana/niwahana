import { auth } from '@/server/auth';
import { hasAccounts } from '@/server/env';
import { fail } from '@/server/guard';

const handle = (req: Request) => (hasAccounts() ? auth().handler(req) : fail(503, 'accounts-off'));
export { handle as GET, handle as POST };
