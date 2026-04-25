import { Sun, Moon, Monitor } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { useProfile } from '@/hooks/useProfile';

type ThemeOption = 'light' | 'dark' | 'system';

export default function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  const { user } = useAuth();
  const { profile, updateProfile } = useProfile();

  const handleSelect = async (next: ThemeOption) => {
    setTheme(next);
    if (user && profile && profile.theme_preference !== next) {
      // Silent persistence — no toast spam on header switch
      void updateProfile({ theme_preference: next });
    }
  };

  const icon = theme === 'dark' ? <Moon className="h-4 w-4" /> 
    : theme === 'light' ? <Sun className="h-4 w-4" /> 
    : <Monitor className="h-4 w-4" />;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon">{icon}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => handleSelect('light')}>
          <Sun className="mr-2 h-4 w-4" /> Jasny
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => handleSelect('dark')}>
          <Moon className="mr-2 h-4 w-4" /> Ciemny
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => handleSelect('system')}>
          <Monitor className="mr-2 h-4 w-4" /> Systemowy
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
