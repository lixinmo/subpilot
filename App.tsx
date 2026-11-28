import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  initialWindowMetrics,
  SafeAreaProvider,
} from 'react-native-safe-area-context';
import { PopoverPortalProvider } from './src/components/PopoverPortal';
import { WorkbenchScreen } from './src/screens/WorkbenchScreen';
import { WorkbenchProvider } from './src/state/useWorkbenchStore';

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <View style={styles.errContainer}>
          <Text style={styles.errTitle}>启动异常诊断</Text>
          <ScrollView style={styles.errScroll}>
            <Text style={styles.errText}>
              {this.state.error.message}
              {'\n\n'}
              {this.state.error.stack}
            </Text>
          </ScrollView>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <RootErrorBoundary>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <WorkbenchProvider>
          <PopoverPortalProvider>
            <StatusBar style="dark" />
            <WorkbenchScreen />
          </PopoverPortalProvider>
        </WorkbenchProvider>
      </SafeAreaProvider>
    </RootErrorBoundary>
  );
}

const styles = StyleSheet.create({
  errContainer: {
    flex: 1,
    backgroundColor: '#FFF1F2',
    paddingTop: 64,
    paddingHorizontal: 20,
    paddingBottom: 32,
  },
  errTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#9F1239',
    marginBottom: 12,
  },
  errScroll: {
    flex: 1,
  },
  errText: {
    fontSize: 12,
    color: '#881337',
    fontFamily: 'Courier',
  },
});
