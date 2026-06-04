import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import AiProvidersListPage from './AiProvidersListPage';
import AiModelsTab from './AiModelsTab';
import AiUsageTab from './AiUsageTab';

export default function AiSettingsPage() {
  return (
    <Tabs defaultValue="providers" className="space-y-4">
      <TabsList className="flex-wrap">
        <TabsTrigger value="providers">Dostawcy AI</TabsTrigger>
        <TabsTrigger value="models">Modele AI</TabsTrigger>
        <TabsTrigger value="usage">Zużycie</TabsTrigger>
      </TabsList>
      <TabsContent value="providers">
        <AiProvidersListPage />
      </TabsContent>
      <TabsContent value="models">
        <AiModelsTab />
      </TabsContent>
      <TabsContent value="usage">
        <AiUsageTab />
      </TabsContent>
    </Tabs>
  );
}
