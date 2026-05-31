import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import AiProvidersListPage from './AiProvidersListPage';

export default function AiSettingsPage() {
  return (
    <Tabs defaultValue="providers" className="space-y-4">
      <TabsList className="flex-wrap">
        <TabsTrigger value="providers">Providers</TabsTrigger>
      </TabsList>
      <TabsContent value="providers">
        <AiProvidersListPage />
      </TabsContent>
    </Tabs>
  );
}
