import React from "react";
import { SeasonalLogo } from "./SeasonalLogo";

export class DashboardErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidUpdate(previousProps) {
    if (previousProps.view !== this.props.view && this.state.error) {
      this.setState({ error: null });
    }
  }
  render() {
    if (this.state.error) {
      return (
        <main className="dashboard-error">
          <SeasonalLogo alt="Danni Express" />
          <h1>Le tableau de bord n’a pas pu se charger.</h1>
          <p>
            Actualisez la page, puis reconnectez-vous. Si le problème persiste, contactez l’assistance Danni Express.
          </p>
          <button onClick={this.props.onExit}>Retour à la connexion</button>
        </main>
      );
    }
    return this.props.children;
  }
}
