'use client';
import { Button } from '@lantern/ui';
import { Printer } from 'lucide-react';

export const PrintButton = () => <Button onClick={() => print()}><Printer />Print</Button>;
