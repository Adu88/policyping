import { WalletIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export type SmsBalanceBadgeProps = {
  /** Balance in EUR, or null when it could not be fetched. */
  balance: number | null;
  thresholdEur: number;
};

const eur = new Intl.NumberFormat('ro-RO', { style: 'currency', currency: 'EUR' });

export function SmsBalanceBadge({ balance, thresholdEur }: SmsBalanceBadgeProps) {
  if (balance === null) {
    return (
      <Badge variant="outline" className="text-muted-foreground" title="Soldul sendSMS nu a putut fi citit">
        <WalletIcon data-icon="inline-start" />
        Sold SMS: indisponibil
      </Badge>
    );
  }
  const low = balance < thresholdEur;
  return (
    <Badge
      variant={low ? 'destructive' : 'outline'}
      role={low ? 'alert' : undefined}
      title={low ? `Sold sub ${eur.format(thresholdEur)} — reîncarcă contul sendSMS` : 'Sold cont sendSMS'}
    >
      <WalletIcon data-icon="inline-start" />
      Sold SMS: {eur.format(balance)}
    </Badge>
  );
}
