import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../ui/card';
import { Tag } from 'lucide-react';

export function PromoManagement() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Promotions Management</h1>
        <p className="text-sm text-gray-500">
          Scheduled post-pilot (AD-037). Legacy mock Edge Function calls have been removed.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Tag className="w-4 h-4 text-indigo-600" />
            Promotions Engine Pending Post-Pilot Rollout
          </CardTitle>
          <CardDescription>
            Server-side promo code validation, redemption limits, expiry controls, and anti-fraud
            rules will be enabled once the core delivery pilot is completed.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-gray-600">
          All active pricing and surge settings are managed under <strong>Pricing Control</strong>.
        </CardContent>
      </Card>
    </div>
  );
}
