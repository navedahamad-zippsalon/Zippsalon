import { useState, useMemo } from 'react';
import { Country, State, City } from 'country-state-city';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Button } from '@/components/ui/button';
import { Check, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';

interface AddressFieldsProps {
  values: {
    line1: string;
    line2?: string;
    pincode: string;
    city?: string;
    state: string;
    country: string;
  };
  onChange: (updates: Record<string, string>) => void;
  errors?: any;
  requiredLine2?: boolean;
}

export function AddressFields({ values, onChange, errors, requiredLine2 = false }: AddressFieldsProps) {
  // Use the library directly to avoid API issues and latency
  // Restrict to India only for now as requested
  const countries = useMemo(() => Country.getAllCountries().filter(c => c.isoCode === 'IN'), []);

  // Find current country and state objects
  const selectedCountry = useMemo(() => {
    if (!values.country) return null;
    const searchStr = values.country.toLowerCase().trim();
    return countries.find(c =>
      c.name.toLowerCase().trim() === searchStr ||
      c.isoCode.toLowerCase().trim() === searchStr
    );
  }, [countries, values.country]);

  const countryCode = selectedCountry?.isoCode || '';

  const states = useMemo(() => {
    if (!countryCode) return [];
    return State.getStatesOfCountry(countryCode);
  }, [countryCode]);

  const selectedState = useMemo(() => {
    if (!values.state || !states.length) return null;
    const searchStr = values.state.toLowerCase().trim();
    return states.find(s =>
      s.name.toLowerCase().trim() === searchStr ||
      s.isoCode.toLowerCase().trim() === searchStr
    );
  }, [states, values.state]);

  const stateCode = selectedState?.isoCode || '';

  const cities = useMemo(() => {
    if (!countryCode || !stateCode) return [];
    return City.getCitiesOfState(countryCode, stateCode);
  }, [countryCode, stateCode]);

  const [countryOpen, setCountryOpen] = useState(false);
  const [stateOpen, setStateOpen] = useState(false);
  const [cityOpen, setCityOpen] = useState(false);

  // Helper to handle selection
  const handleSelect = (field: string, name: string, closePopover: () => void) => {
    console.log(`Selecting ${field}: ${name}`);
    if (field === 'country') {
      onChange({ country: name, state: '', city: '' });
    } else if (field === 'state') {
      onChange({ state: name, city: '' });
    } else {
      onChange({ [field]: name });
    }
    closePopover();
  };

  return (
    <div className="space-y-4">
      {/* Row 1: Address line 1, line 2, pincode */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-2">
          <Label>Address Line 1 *</Label>
          <Input 
            value={values.line1 || ''} 
            onChange={(e) => onChange({ line1: e.target.value })} 
            placeholder="Street address"
            className={cn(errors?.line1 && "border-destructive")}
          />
          {errors?.line1 && <p className="text-[10px] text-destructive">{errors.line1.message}</p>}
        </div>
        <div className="space-y-2">
          <Label>Address Line 2 {requiredLine2 ? '*' : '(Optional)'}</Label>
          <Input 
            value={values.line2 || ''} 
            onChange={(e) => onChange({ line2: e.target.value })} 
            placeholder="Apartment, suite, etc."
            required={requiredLine2}
          />
        </div>
        <div className="space-y-2">
          <Label>Pincode *</Label>
          <Input 
            value={values.pincode || ''} 
            onChange={(e) => onChange({ pincode: e.target.value })} 
            placeholder="Pincode"
            className={cn(errors?.pincode && "border-destructive")}
          />
          {errors?.pincode && <p className="text-[10px] text-destructive">{errors.pincode.message}</p>}
        </div>
      </div>

      {/* Row 2: Country, state, city */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Country */}
        <div className="space-y-2">
          <Label>Country *</Label>
          <Popover open={countryOpen} onOpenChange={setCountryOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                className={cn(
                  "w-full justify-between bg-background font-normal text-left h-auto py-2",
                  errors?.country && "border-destructive"
                )}
              >
                <span className="truncate">{selectedCountry?.name || values.country || "Select country..."}</span>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[300px] p-0" align="start">
              <Command>
                <CommandInput placeholder="Search country..." />
                <CommandList>
                  <CommandEmpty>No country found.</CommandEmpty>
                  <CommandGroup>
                    {countries.map((c) => (
                      <CommandItem
                        key={c.isoCode}
                        value={c.name}
                        onSelect={() => handleSelect('country', c.name, () => setCountryOpen(false))}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            selectedCountry?.isoCode === c.isoCode ? "opacity-100" : "opacity-0"
                          )}
                        />
                        {c.name}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          {errors?.country && <p className="text-[10px] text-destructive">{errors.country.message}</p>}
        </div>

        {/* State */}
        <div className="space-y-2">
          <Label>State *</Label>
          <Popover open={stateOpen} onOpenChange={setStateOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                className={cn(
                  "w-full justify-between bg-background font-normal text-left h-auto py-2",
                  errors?.state && "border-destructive"
                )}
                disabled={!countryCode}
              >
                <span className="truncate">{selectedState?.name || values.state || "Select state..."}</span>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[300px] p-0" align="start">
              <Command>
                <CommandInput placeholder="Search state..." />
                <CommandList>
                  <CommandEmpty>No state found.</CommandEmpty>
                  <CommandGroup>
                    {states.map((s) => (
                      <CommandItem
                        key={`${s.countryCode}-${s.isoCode}`}
                        value={s.name}
                        onSelect={() => handleSelect('state', s.name, () => setStateOpen(false))}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            selectedState?.isoCode === s.isoCode ? "opacity-100" : "opacity-0"
                          )}
                        />
                        {s.name}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          {errors?.state && <p className="text-[10px] text-destructive">{errors.state.message}</p>}
        </div>

        {/* City */}
        <div className="space-y-2">
          <Label>City (Optional)</Label>
          <Popover open={cityOpen} onOpenChange={setCityOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                className="w-full justify-between bg-background font-normal text-left h-auto py-2"
                disabled={!stateCode}
              >
                <span className="truncate">{values.city || "Select city..."}</span>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[300px] p-0" align="start">
              <Command>
                <CommandInput placeholder="Search city..." />
                <CommandList>
                  <CommandEmpty>No city found.</CommandEmpty>
                  <CommandGroup>
                    {cities.map((c, i) => (
                      <CommandItem
                        key={`${c.name}-${i}`}
                        value={c.name}
                        onSelect={() => handleSelect('city', c.name, () => setCityOpen(false))}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            values.city === c.name ? "opacity-100" : "opacity-0"
                          )}
                        />
                        {c.name}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </div>
  );
}
