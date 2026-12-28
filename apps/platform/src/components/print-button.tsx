'use client';
import { Button } from '@guardian/ui';
import { Printer } from 'lucide-react';

export const PrintButton = () => <Button onClick={() => print()}><Printer />Print</Button>;
