import React from 'react';
import { AlertCircle } from 'lucide-react';
import { SEMESTER_SUBJECTS, VALID_SEMESTERS } from '../../lib/semesterData';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default function SubjectConfiguration() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">
          Subject Configuration
        </h2>
        <p className="text-sm text-textMuted mt-0.5">
          Current subject allowlists used by upload forms and backend validation.
        </p>
      </div>

      <Alert className="border-brass-border bg-brass-muted text-brass-foreground">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>
          Subject editing endpoints are not implemented yet. Until that phase is built, update subject lists in both frontend and backend configuration files.
        </AlertDescription>
      </Alert>

      <div className="grid gap-4 lg:grid-cols-2">
        {VALID_SEMESTERS.map((semester) => {
          const subjects = SEMESTER_SUBJECTS[semester] || [];
          return (
            <Card key={semester}>
              <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
                <CardTitle className="text-base font-semibold">{semester}</CardTitle>
                <Badge variant="outline" className="tabular-nums text-xs">
                  {subjects.length} subject{subjects.length !== 1 ? 's' : ''}
                </Badge>
              </CardHeader>

              <CardContent>
                {subjects.length > 0 ? (
                  <ul className="space-y-1.5">
                    {subjects.map((subject) => (
                      <li
                        key={subject}
                        className="rounded-md bg-canvas border border-border px-3 py-2 text-xs sm:text-sm text-textSecondary"
                      >
                        {subject}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-md bg-canvas border border-border px-3 py-3 text-xs sm:text-sm text-textMuted">
                    No fixed allowlist. Uploads can use custom subject names.
                  </p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
