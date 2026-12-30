import React from 'react';
import { useNavigate } from 'react-router-dom';
import { FileQuestion, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export default function NotFound() {
  const navigate = useNavigate();

  return (
    <main className="min-h-screen bg-background text-foreground flex items-center justify-center px-4">
      <div className="text-center max-w-md space-y-4">
        <div className="flex justify-center">
          <div className="w-16 h-16 rounded-xl bg-secondary text-primaryText border border-border flex items-center justify-center">
            <FileQuestion size={30} />
          </div>
        </div>

        <Badge variant="outline" className="uppercase tracking-widest text-[11px]">
          404
        </Badge>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
          Page not found
        </h1>
        <p className="text-textMuted text-sm leading-relaxed">
          The page you are looking for does not exist or may have been moved.
          Check the URL or head back to the dashboard.
        </p>

        <div className="pt-2">
          <Button
            type="button"
            onClick={() => navigate('/', { replace: true })}
            className="gap-2"
          >
            <ArrowLeft size={15} />
            Return to Home
          </Button>
        </div>
      </div>
    </main>
  );
}
