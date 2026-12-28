import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useAuthStore } from '@/store/useAuthStore';
import { userService } from '@/services/user.service';
import { authService } from '@/services/auth.service';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  User,
  Lock,
  Store,
  Globe2,
  Calendar as CalendarIcon,
  Plus,
  Trash2,
  Upload,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Phone,
  MapPin,
  Clock,
  IndianRupee,
  Clock3,
  ShieldAlert
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from '@/components/ui/dialog';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import apiClient from '@/lib/api-client';
import PhoneInput from 'react-phone-number-input';
import { parsePhoneNumber } from 'libphonenumber-js';
import 'react-phone-number-input/style.css';
import '@/styles/phone-input.css';
import { AddressFields } from '@/components/shared/AddressFields';
import { LanguageSettings } from '@/components/i18n/LanguageSettings';
import { useLanguage } from '@/i18n/useLanguage';

// --- Schemas ---

const profileSchema = z.object({
  firstName: z.string().min(2, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  dob: z.date().optional(),
});

const securitySchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters'),
  confirmPassword: z.string().min(1, 'Please confirm your password'),
}).refine((data) => data.newPassword === data.confirmPassword, {
  message: "Passwords don't match",
  path: ["confirmPassword"],
});

const dayTimingSchema = z.object({
  isOpen: z.boolean().default(true),
  open: z.string().default('09:00'),
  close: z.string().default('21:00'),
});

const salonSchema = z.object({
  name: z.string().min(2, 'Salon name is required'),
  description: z.string().optional(),
  avgPrice: z.coerce.number().min(0),
  avgWaitTime: z.coerce.number().min(0),
  timings: z.record(z.string(), dayTimingSchema).optional(),
  address: z.object({
    line1: z.string().min(1, 'Street address is required'),
    line2: z.string().optional(),
    city: z.string().optional(),
    state: z.string().min(1, 'State is required'),
    pincode: z.string().min(1, 'Pincode is required'),
    country: z.string().min(1, 'Country is required'),
  }).optional(),
  contacts: z.array(z.object({
    phone: z.string().min(5, 'Phone number is required'),
    email: z.string().email().optional().or(z.literal('')),
    isPrimary: z.boolean().default(false),
    isWhatsapp: z.boolean().default(false),
  })).min(1, 'At least one contact is required'),
});

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const DEFAULT_TIMINGS = DAYS.reduce((acc, day) => ({
  ...acc,
  [day]: { isOpen: true, open: '09:00', close: '21:00' }
}), {});

// --- Components ---

export default function SettingsPage() {
  const { user, updateUser } = useAuthStore();
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const isVendor = user?.roles?.includes('VENDOR') || false;
  const isAdmin = user?.roles?.includes('ADMIN') || false;
  const isProfileIncomplete = isVendor && !isAdmin && user?.isProfileCompleted === false;

  const [showCompletionDialog, setShowCompletionDialog] = useState(false);

  useEffect(() => {
    if (isProfileIncomplete && searchParams.get('force') === 'true') {
      setShowCompletionDialog(true);
    }
  }, [isProfileIncomplete, searchParams]);

  const activeTab = searchParams.get('tab') || 'profile';

  const handleTabChange = (val: string) => {
    setSearchParams({ tab: val });
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t('settings.title')}</h1>
        <p className="text-muted-foreground mt-1">{t('settings.description')}</p>
      </div>

      <Tabs defaultValue="profile" value={activeTab} onValueChange={handleTabChange} className="space-y-6">
        <TabsList className="grid w-full grid-cols-2 md:w-auto md:inline-flex">
          <TabsTrigger value="profile" className="flex items-center gap-2">
            <User className="h-4 w-4" /> {t('settings.my_profile')}
          </TabsTrigger>
          <TabsTrigger value="security" className="flex items-center gap-2">
            <Lock className="h-4 w-4" /> {t('settings.password')}
          </TabsTrigger>
          {isVendor && (
            <TabsTrigger value="salon" className="flex items-center gap-2">
              <Store className="h-4 w-4" /> {t('settings.salon_details')}
            </TabsTrigger>
          )}
          <TabsTrigger value="language" className="flex items-center gap-2">
            <Globe2 className="h-4 w-4" /> {isAdmin ? t('settings.language_localization') : t('settings.language')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="space-y-4">
          <ProfileTab />
        </TabsContent>

        <TabsContent value="security" className="space-y-4">
          <SecurityTab isAdmin={isAdmin} />
        </TabsContent>

        {isVendor && (
          <TabsContent value="salon" className="space-y-4">
            <SalonTab onUpdate={() => updateUser({ isProfileCompleted: true })} />
          </TabsContent>
        )}
        <TabsContent value="language" className="space-y-4">
          <LanguageSettings admin={isAdmin} />
        </TabsContent>
      </Tabs>

      <Dialog open={showCompletionDialog} onOpenChange={setShowCompletionDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="mx-auto w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mb-4">
              <ShieldAlert className="h-6 w-6 text-primary" />
            </div>
            <DialogTitle className="text-center text-2xl font-bold">{t('settings.complete_profile')}</DialogTitle>
            <DialogDescription className="text-center">
              {t('settings.welcome_profile')}
            </DialogDescription>
          </DialogHeader>
          <div className="bg-muted/50 p-4 rounded-lg space-y-2">
            <p className="text-sm font-medium">{t('settings.why_complete')}</p>
            <ul className="text-xs text-muted-foreground list-disc list-inside space-y-1">
              <li>{t('settings.profile_visibility')}</li>
              <li>{t('settings.online_bookings')}</li>
              <li>{t('settings.business_reporting')}</li>
            </ul>
          </div>
          <DialogFooter>
            <Button className="w-full" onClick={() => {
              setShowCompletionDialog(false);
              handleTabChange('salon');
            }}>
              {t('settings.lets_do_it')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ProfileTab() {
  const { user, updateUser } = useAuthStore();
  const [loading, setLoading] = useState(false);

  const { register, handleSubmit, setValue, watch, formState: { errors } } = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      firstName: user?.firstName || '',
      lastName: user?.lastName || '',
      gender: (user as any)?.gender || 'MALE',
      dob: (user as any)?.dob ? new Date((user as any).dob) : undefined,
    }
  });

  useEffect(() => {
    if (user) {
      setValue('firstName', user.firstName || '');
      setValue('lastName', user.lastName || '');
      setValue('gender', (user.gender as any) || 'MALE');
      setValue('dob', user.dob ? new Date(user.dob) : undefined);
    }
  }, [user, setValue]);

  const dob = watch('dob');

  const onSubmit = async (data: any) => {
    setLoading(true);
    try {
      const res = await userService.updateProfile(data);
      if (res.success) {
        updateUser(res.data);
        toast.success('Profile updated successfully');
      }
    } catch (err) {
      toast.error('Failed to update profile');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="border-border/50 bg-card/50 backdrop-blur-sm">
      <CardHeader>
        <CardTitle>My Profile</CardTitle>
        <CardDescription>Update your personal information. Email and phone cannot be changed.</CardDescription>
      </CardHeader>
      <form onSubmit={handleSubmit(onSubmit)}>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label htmlFor="firstName">First Name</Label>
              <Input id="firstName" {...register('firstName')} />
              {errors.firstName && <p className="text-xs text-destructive">{errors.firstName.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="lastName">Last Name</Label>
              <Input id="lastName" {...register('lastName')} />
              {errors.lastName && <p className="text-xs text-destructive">{errors.lastName.message}</p>}
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input value={user?.email} disabled className="bg-muted/50" />
            </div>
            <div className="space-y-2">
              <Label>Phone Number</Label>
              <PhoneInput
                onChange={() => {}}
                international
                defaultCountry="IN"
                countries={['IN']}
                disabled
                value={(() => {
                  if (!user?.phone) return '';
                  if (user.phone.startsWith('+')) return user.phone;
                  const code = user.countryCode?.replace('+', '') || '91';
                  return `+${code}${user.phone}`;
                })()}
                className="flex h-10 w-full rounded-md border border-input bg-muted/50 px-3 py-2 text-sm cursor-not-allowed opacity-70"
              />
            </div>
            <div className="space-y-2">
              <Label>Gender</Label>
              <Select onValueChange={(val) => setValue('gender', val as any)} defaultValue={watch('gender')}>
                <SelectTrigger>
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MALE">Male</SelectItem>
                  <SelectItem value="FEMALE">Female</SelectItem>
                  <SelectItem value="OTHER">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Date of Birth</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant={"outline"}
                    className={cn(
                      "w-full justify-start text-left font-normal",
                      !dob && "text-muted-foreground"
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {dob ? format(dob, "PPP") : <span>Pick a date</span>}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0">
                  <Calendar
                    mode="single"
                    selected={dob}
                    onSelect={(date) => setValue('dob', date)}
                    defaultMonth={dob || new Date()}
                    captionLayout="dropdown"
                    disabled={(date) => date > new Date() || date < new Date("1900-01-01")}
                    fixedWeeks
                  />
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </CardContent>
        <CardFooter className="border-t border-border/50 pt-6">
          <Button type="submit" disabled={loading} className="w-full md:w-auto">
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
            Save Changes
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

function SecurityTab({ isAdmin }: { isAdmin: boolean }) {
  const [loading, setLoading] = useState(false);

  const { register, handleSubmit, reset, formState: { errors } } = useForm({
    resolver: zodResolver(securitySchema)
  });

  const onSubmit = async (data: any) => {
    setLoading(true);
    try {
      await authService.changePassword(data);
      toast.success('Password updated successfully');
      reset();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="border-border/50 bg-card/50  relative overflow-hidden">
      {isAdmin && (
        <div className="absolute inset-0 z-50 flex items-center justify-center transition-all">
          <div className="max-w-md mx-6 p-8 rounded-2xl border border-border bg-card shadow-2xl text-center space-y-4 animate-in zoom-in-95 duration-300">
            <div className="mx-auto w-12 h-12 rounded-full bg-destructive/10 flex items-center justify-center">
              <AlertCircle className="h-6 w-6 text-destructive" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-bold tracking-tight">Admin Restricted</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                For security reasons, administrator passwords cannot be updated via the frontend dashboard.
                Please update directly through the database.
              </p>
            </div>
          </div>
        </div>
      )}

      <CardHeader className={cn(isAdmin && "opacity-40 grayscale-[0.5]")}>
        <CardTitle>Password Settings</CardTitle>
        <CardDescription>Update your password to keep your account secure.</CardDescription>
      </CardHeader>
      <form onSubmit={handleSubmit(onSubmit)} className={cn(isAdmin && "opacity-40 grayscale-[0.5]")}>
        <CardContent className="space-y-4 max-w-md">
          <div className="space-y-2">
            <Label htmlFor="currentPassword">Current Password</Label>
            <Input id="currentPassword" type="password" {...register('currentPassword')} disabled={isAdmin} />
            {errors.currentPassword && <p className="text-xs text-destructive">{errors.currentPassword.message}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="newPassword">New Password</Label>
            <Input id="newPassword" type="password" {...register('newPassword')} disabled={isAdmin} />
            {errors.newPassword && <p className="text-xs text-destructive">{errors.newPassword.message}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirmPassword">Confirm New Password</Label>
            <Input id="confirmPassword" type="password" {...register('confirmPassword')} disabled={isAdmin} />
            {errors.confirmPassword && <p className="text-xs text-destructive">{errors.confirmPassword.message}</p>}
          </div>
        </CardContent>
        <CardFooter className="border-t border-border/50 pt-6">
          <Button type="submit" disabled={loading || isAdmin}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Lock className="mr-2 h-4 w-4" />}
            Update Password
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

function SalonTab({ onUpdate }: { onUpdate?: () => void }) {
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  const { register, handleSubmit, setValue, control, watch, formState: { errors } } = useForm({
    resolver: zodResolver(salonSchema),
    defaultValues: {
      name: '',
      description: '',
      timings: DEFAULT_TIMINGS,
      avgPrice: 0,
      avgWaitTime: 0,
      address: {
        line1: '',
        city: '',
        state: '',
        pincode: '',
        country: 'India'
      },
      contacts: [] as any[]
    }
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "contacts"
  });

  const timings = watch('timings');

  useEffect(() => {
    const fetchSalon = async () => {
      try {
        const data = await userService.getMySalon();
        if (data) {
          setValue('name', data.name);
          setValue('description', data.description || '');
          setValue('avgPrice', data.avgPrice || 0);
          setValue('avgWaitTime', data.avgWaitTime || 0);
          if (data.timings && typeof data.timings === 'object') {
            setValue('timings', data.timings);
          }
          if (data.address) {
            setValue('address', data.address);
          }
          if (data.contacts && data.contacts.length > 0) {
            // Map backend contacts to include full phone string for PhoneInput if needed, 
            // but let's assume PhoneInput handles the parsed string.
            const mappedContacts = data.contacts.map((c: any) => ({
              ...c,
              phone: `+${c.countryCode}${c.phone}`
            }));
            setValue('contacts', mappedContacts);
          } else {
            // Ensure at least one contact if none exists
            append({ phone: '', email: '', isPrimary: true, isWhatsapp: false });
          }
          if (data.images) {
            setImages(data.images.map((img: any) => img.url));
          }
        } else {
          // Initial state for new salon
          append({ phone: '', email: '', isPrimary: true, isWhatsapp: false });
        }
      } catch (err) {
        toast.error('Failed to load salon details');
      } finally {
        setFetching(false);
      }
    };
    fetchSalon();
  }, [setValue]);

  const onImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    if (images.length >= 10) {
      toast.error('Maximum 10 images allowed');
      return;
    }

    setUploading(true);
    try {
      const file = e.target.files[0];
      const formData = new FormData();
      formData.append('file', file);

      const res = await apiClient.post('/upload?folder=salon-images', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        }
      });

      if (res.data.success) {
        setImages([...images, res.data.data.url]);
        toast.success('Image uploaded');
      }
    } catch (err) {
      toast.error('Upload failed');
    } finally {
      setUploading(false);
      if (e.target) {
        e.target.value = '';
      }
    }
  };

  const removeImage = (index: number) => {
    setImages(images.filter((_, i) => i !== index));
  };

  const onSubmit = async (data: any) => {
    setLoading(true);
    try {
      // Parse phone numbers back to code/number using libphonenumber-js
      const parsedContacts = data.contacts.map((c: any) => {
        try {
          if (c.phone) {
            const phoneNumber = parsePhoneNumber(c.phone);
            if (phoneNumber) {
              return {
                ...c,
                phone: phoneNumber.nationalNumber,
                countryCode: phoneNumber.countryCallingCode
              };
            }
          }
        } catch (e) {
          console.error('Phone parsing error:', e);
        }
        return c;
      });

      await userService.updateMySalon({ ...data, contacts: parsedContacts, images });
      toast.success('Salon details updated');
      if (onUpdate) onUpdate();
    } catch (err) {
      toast.error('Update failed');
    } finally {
      setLoading(false);
    }
  };

  if (fetching) {
    return (
      <div className="h-64 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <Card className="border-border/50 bg-card/50 backdrop-blur-sm">
      <CardHeader>
        <CardTitle>Salon Details</CardTitle>
        <CardDescription>Manage your salon's public profile, hours, and contact information.</CardDescription>
      </CardHeader>
      <form onSubmit={handleSubmit(onSubmit)}>
        <CardContent className="space-y-10">
          {/* Basic Info */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label htmlFor="salonName">Salon Name</Label>
              <Input id="salonName" {...register('name')} />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <IndianRupee className="h-4 w-4" /> Avg. Price
                </Label>
                <Input type="number" {...register('avgPrice')} />
              </div>
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Clock3 className="h-4 w-4" /> Wait Time (m)
                </Label>
                <Input type="number" {...register('avgWaitTime')} />
              </div>
            </div>
            <div className="md:col-span-2 space-y-2">
              <Label htmlFor="description">Description</Label>
              <Textarea id="description" rows={3} {...register('description')} placeholder="Tell us about your salon..." />
            </div>
          </div>

          {/* Store Timings UI */}
          <div className="space-y-4 pt-4 border-t border-border/50">
            <h3 className="text-lg font-medium flex items-center gap-2">
              <Clock className="h-5 w-5 text-primary" /> Salon  Hours
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {DAYS.map((day) => (
                <div key={day} className="p-4 rounded-xl border border-border/50 bg-muted/20 space-y-3 transition-all hover:bg-muted/30">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{day}</span>
                    <div className="flex items-center gap-2">
                      <span className={cn("text-[10px] font-bold uppercase", timings?.[day]?.isOpen ? "text-primary" : "text-muted-foreground")}>
                        {timings?.[day]?.isOpen ? "Opened" : "Closed"}
                      </span>
                      <Switch
                        checked={timings?.[day]?.isOpen}
                        onCheckedChange={(val) => setValue(`timings.${day}.isOpen`, val)}
                      />
                    </div>
                  </div>

                  {timings?.[day]?.isOpen && (
                    <div className="grid grid-cols-2 gap-2 animate-in fade-in slide-in-from-top-1 duration-300">
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold text-muted-foreground">Open</Label>
                        <Input type="time" {...register(`timings.${day}.open`)} className="h-8 text-xs" />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold text-muted-foreground">Close</Label>
                        <Input type="time" {...register(`timings.${day}.close`)} className="h-8 text-xs" />
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Address */}
          <div className="space-y-4 pt-4 border-t border-border/50">
            <h3 className="text-lg font-medium flex items-center gap-2">
              <MapPin className="h-5 w-5 text-primary" /> Location
            </h3>
            <AddressFields 
              values={watch('address') || { line1: '', line2: '', city: '', state: '', pincode: '', country: '' }}
              onChange={(updates) => {
                Object.entries(updates).forEach(([field, value]) => {
                  setValue(`address.${field}` as any, value);
                });
              }}
              errors={errors.address}
            />
          </div>

          {/* Contacts */}
          <div className="space-y-4 pt-4 border-t border-border/50">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-medium flex items-center gap-2">
                <Phone className="h-5 w-5 text-primary" /> Contact Details
              </h3>
              <Button type="button" variant="outline" size="sm" onClick={() => append({ phone: '', email: '', isPrimary: false, isWhatsapp: false })}>
                <Plus className="h-4 w-4 mr-1" /> Add Contact
              </Button>
            </div>

            <div className="space-y-3">
              {fields.map((field, index) => (
                <div key={field.id} className="flex flex-col md:flex-row items-start md:items-center gap-4 p-4 rounded-xl bg-card border border-border/60 transition-colors hover:border-primary/30 group">
                  <div className="flex-1 w-full grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <Label className="text-[10px] uppercase font-bold text-muted-foreground">Phone Number</Label>
                      <Controller
                        control={control}
                        name={`contacts.${index}.phone`}
                        render={({ field }) => (
                          <PhoneInput
                            international
                            defaultCountry="IN"
                            countries={['IN']}
                            value={field.value}
                            onChange={field.onChange}
                            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm focus-within:ring-1 focus-within:ring-ring"
                          />
                        )}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] uppercase font-bold text-muted-foreground">Email (Optional)</Label>
                      <Input type="email" {...register(`contacts.${index}.email`)} className="h-9 text-sm" />
                    </div>
                  </div>

                  <div className="flex items-center gap-4 px-2">
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={watch(`contacts.${index}.isPrimary`)}
                        onCheckedChange={(checked) => setValue(`contacts.${index}.isPrimary`, checked)}
                      />
                      <span className="text-xs font-medium">Primary</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={watch(`contacts.${index}.isWhatsapp`)}
                        onCheckedChange={(checked) => setValue(`contacts.${index}.isWhatsapp`, checked)}
                      />
                      <span className="text-xs font-medium">WhatsApp</span>
                    </div>
                  </div>

                  {index > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => remove(index)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
            {errors.contacts && <p className="text-xs text-destructive">{errors.contacts.message}</p>}
          </div>

          {/* Images */}
          <div className="space-y-4 pt-4 border-t border-border/50">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-medium flex items-center gap-2">
                <Upload className="h-5 w-5 text-primary" /> Gallery
              </h3>
              <Badge variant="secondary" className="font-bold">{images.length} / 10</Badge>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
              {images.map((url, i) => (
                <div key={i} className="relative aspect-square rounded-xl overflow-hidden border border-border group shadow-sm">
                  <img src={url} alt={`Salon ${i}`} className="w-full h-full object-cover transition-transform group-hover:scale-110" />
                  <button
                    type="button"
                    onClick={() => removeImage(i)}
                    className="absolute top-2 right-2 p-1.5 bg-destructive/90 text-white rounded-full opacity-0 group-hover:opacity-100 transition-all hover:bg-destructive"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}

              {images.length < 10 && (
                <label className={cn(
                  "flex flex-col items-center justify-center aspect-square rounded-xl border-2 border-dashed border-border/50 cursor-pointer hover:border-primary hover:bg-primary/5 transition-all group",
                  uploading && "opacity-50 cursor-not-allowed"
                )}>
                  <div className="p-3 rounded-full bg-muted group-hover:bg-primary/20 transition-colors">
                    {uploading ? <Loader2 className="h-6 w-6 animate-spin text-primary" /> : <Plus className="h-6 w-6 text-muted-foreground group-hover:text-primary" />}
                  </div>
                  <span className="text-[10px] mt-2 uppercase font-bold text-muted-foreground group-hover:text-primary">Add Image</span>
                  <input type="file" className="hidden" accept="image/*" onChange={onImageUpload} disabled={uploading} />
                </label>
              )}
            </div>
          </div>
        </CardContent>

        <CardFooter className="border-t border-border/50 pt-8">
          <Button type="submit" disabled={loading} className="w-full h-12 text-lg font-bold shadow-xl shadow-primary/20 transition-all hover:scale-[1.01] active:scale-[0.99]">
            {loading ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <CheckCircle2 className="mr-2 h-5 w-5" />}
            Save All Changes
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
